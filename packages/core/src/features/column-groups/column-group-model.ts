/**
 * Column Group Model - Manages hierarchical column group structure
 * Uses DependencyGraph for hierarchy validation and traversal
 */

import { DependencyGraph } from '@zengrid/shared';
import { ColumnGroup, ColumnGroupModelConfig, ValidationResult, GroupNode } from './types';

/**
 * Default configuration
 */
const DEFAULT_CONFIG: Required<ColumnGroupModelConfig> = {
  maxDepth: 10,
  autoCalculateLevels: true,
  validateHierarchy: true,
};

/**
 * ColumnGroupModel - Manages column groups with hierarchical structure
 *
 * Features:
 * - Nested groups (2+ levels)
 * - Cycle detection using DependencyGraph
 * - Automatic level calculation
 * - Group expansion/collapse state
 * - Validation of group hierarchy
 * - Efficient traversal and queries
 */
export class ColumnGroupModel {
  private groups: Map<string, ColumnGroup> = new Map();
  private dependencyGraph: DependencyGraph;
  private config: Required<ColumnGroupModelConfig>;

  constructor(config: ColumnGroupModelConfig = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.dependencyGraph = new DependencyGraph();
  }

  /**
   * Add a new column group
   * @throws Error if validation fails and validateHierarchy is enabled
   */
  addGroup(group: ColumnGroup): void {
    // Validate before adding
    if (this.config.validateHierarchy) {
      const validation = this.validateGroup(group);
      if (!validation.valid) {
        throw new Error(`Invalid group: ${validation.errors.join(', ')}`);
      }
    }

    // Store the group
    const groupCopy = { ...group, children: [...(group.children || [])] };
    this.groups.set(group.groupId, groupCopy);

    // Update dependency graph
    this.dependencyGraph.addNode(group.groupId);
    if (group.parentGroupId) {
      this.dependencyGraph.addDependency(group.groupId, group.parentGroupId);
    }

    // Calculate level if auto-calculate is enabled
    if (this.config.autoCalculateLevels) {
      this.calculateGroupLevel(group.groupId);
    }

    // Update parent's children list
    if (group.parentGroupId) {
      const parent = this.groups.get(group.parentGroupId);
      if (parent && !parent.children.includes(group.groupId)) {
        parent.children.push(group.groupId);
      }
    }
  }

  /**
   * Remove a column group and optionally its children
   */
  removeGroup(groupId: string, removeChildren: boolean = false): void {
    const group = this.groups.get(groupId);
    if (!group) {
      return;
    }

    // Remove children first if requested
    if (removeChildren) {
      const children = [...group.children];
      children.forEach((childId) => this.removeGroup(childId, true));
    } else {
      // Re-parent children to this group's parent
      group.children.forEach((childId) => {
        const child = this.groups.get(childId);
        if (child) {
          child.parentGroupId = group.parentGroupId;
          this.dependencyGraph.removeDependency(childId, groupId);
          if (group.parentGroupId) {
            this.dependencyGraph.addDependency(childId, group.parentGroupId);
          }
        }
      });

      // Update parent's children list
      if (group.parentGroupId) {
        const parent = this.groups.get(group.parentGroupId);
        if (parent) {
          parent.children = parent.children.filter((id) => id !== groupId);
          parent.children.push(...group.children);
        }
      }
    }

    // Remove from parent's children list
    if (group.parentGroupId) {
      const parent = this.groups.get(group.parentGroupId);
      if (parent) {
        parent.children = parent.children.filter((id) => id !== groupId);
      }
    }

    // Remove from graph and map
    this.dependencyGraph.removeNode(groupId);
    this.groups.delete(groupId);
  }

  /**
   * Update an existing group
   */
  updateGroup(groupId: string, updates: Partial<ColumnGroup>): void {
    const group = this.groups.get(groupId);
    if (!group) {
      throw new Error(`Group not found: ${groupId}`);
    }

    const parentChanging =
      updates.parentGroupId !== undefined && updates.parentGroupId !== group.parentGroupId;
    const oldParentId = group.parentGroupId;
    const newParentId = parentChanging ? updates.parentGroupId! : oldParentId;

    // Validate before any mutation
    if (parentChanging && newParentId !== null) {
      if (newParentId === groupId) {
        throw new Error(`Group cannot be its own parent: ${groupId}`);
      }
      if (!this.groups.has(newParentId)) {
        throw new Error(`Parent group not found: ${newParentId}`);
      }
      if (this.config.validateHierarchy) {
        if (this.dependencyGraph.wouldCreateCycle(groupId, newParentId)) {
          throw new Error(`Update would create a cycle in group hierarchy`);
        }
        const parentAncestors = this.getAncestorGroups(newParentId);
        if (parentAncestors.length + 1 >= this.config.maxDepth) {
          throw new Error(`Max depth exceeded: ${this.config.maxDepth}`);
        }
      }
    }

    // Apply graph and parent/child updates with rollback on error
    if (parentChanging) {
      const oldParent = oldParentId ? this.groups.get(oldParentId) : undefined;
      const prevOldChildren = oldParent ? [...oldParent.children] : undefined;
      const newParent = newParentId ? this.groups.get(newParentId) : undefined;
      const prevNewChildren = newParent ? [...newParent.children] : undefined;

      try {
        if (oldParentId) {
          this.dependencyGraph.removeDependency(groupId, oldParentId);
          if (oldParent) {
            oldParent.children = oldParent.children.filter((id) => id !== groupId);
          }
        }

        if (newParentId) {
          this.dependencyGraph.addDependency(groupId, newParentId);
          if (newParent && !newParent.children.includes(groupId)) {
            newParent.children.push(groupId);
          }
        }

        Object.assign(group, updates);
      } catch (err) {
        // Rollback graph and parent/child lists
        if (newParentId) {
          this.dependencyGraph.removeDependency(groupId, newParentId);
          if (newParent && prevNewChildren) {
            newParent.children = prevNewChildren;
          }
        }
        if (oldParentId) {
          this.dependencyGraph.addDependency(groupId, oldParentId);
          if (oldParent && prevOldChildren) {
            oldParent.children = prevOldChildren;
          }
        }
        throw err;
      }
    } else {
      Object.assign(group, updates);
    }

    // Recalculate levels if needed
    if (this.config.autoCalculateLevels && parentChanging) {
      this.recalculateAllLevels();
    }
  }

  /**
   * Get a group by ID
   */
  getGroup(groupId: string): ColumnGroup | undefined {
    const group = this.groups.get(groupId);
    return group ? { ...group } : undefined;
  }

  /**
   * Get all groups
   */
  getAllGroups(): ColumnGroup[] {
    return Array.from(this.groups.values()).map((g) => ({ ...g }));
  }

  /**
   * Get root groups (groups without parents)
   */
  getRootGroups(): ColumnGroup[] {
    return this.getAllGroups().filter((g) => !g.parentGroupId);
  }

  /**
   * Get child groups of a parent
   */
  getChildGroups(parentGroupId: string): ColumnGroup[] {
    const parent = this.groups.get(parentGroupId);
    if (!parent) {
      return [];
    }
    return parent.children
      .map((childId) => this.groups.get(childId))
      .filter((g): g is ColumnGroup => g !== undefined)
      .map((g) => ({ ...g }));
  }

  /**
   * Get all descendant groups (recursive)
   */
  getDescendantGroups(groupId: string): ColumnGroup[] {
    const descendants: ColumnGroup[] = [];
    const queue = [groupId];

    while (queue.length > 0) {
      const currentId = queue.shift()!;
      const children = this.getChildGroups(currentId);
      descendants.push(...children);
      queue.push(...children.map((c) => c.groupId));
    }

    return descendants;
  }

  /**
   * Get ancestor groups (path to root)
   */
  getAncestorGroups(groupId: string): ColumnGroup[] {
    const ancestors: ColumnGroup[] = [];
    let currentId: string | null = groupId;

    while (currentId) {
      const group = this.groups.get(currentId);
      if (!group || !group.parentGroupId) {
        break;
      }
      const parent = this.groups.get(group.parentGroupId);
      if (parent) {
        ancestors.push({ ...parent });
      }
      currentId = group.parentGroupId;
    }

    return ancestors;
  }

  /**
   * Build hierarchy tree starting from root groups
   */
  buildHierarchyTree(): GroupNode[] {
    const rootGroups = this.getRootGroups();
    return rootGroups.map((group) => this.buildGroupNode(group, null, 0));
  }

  /**
   * Expand a group
   */
  expandGroup(groupId: string): void {
    const group = this.groups.get(groupId);
    if (group) {
      group.expanded = true;
    }
  }

  /**
   * Collapse a group
   */
  collapseGroup(groupId: string): void {
    const group = this.groups.get(groupId);
    if (group) {
      group.expanded = false;
    }
  }

  /**
   * Toggle group expansion state
   */
  toggleGroup(groupId: string): void {
    const group = this.groups.get(groupId);
    if (group) {
      group.expanded = !group.expanded;
    }
  }

  /**
   * Check if a group is expanded
   */
  isExpanded(groupId: string): boolean {
    return this.groups.get(groupId)?.expanded ?? true;
  }

  /**
   * Validate a group
   */
  validateGroup(group: ColumnGroup): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Check required fields
    if (!group.groupId) {
      errors.push('groupId is required');
    }
    if (!group.headerName) {
      errors.push('headerName is required');
    }

    // Check for duplicate ID
    if (group.groupId && this.groups.has(group.groupId)) {
      errors.push(`Duplicate groupId: ${group.groupId}`);
    }

    // Check parent exists
    if (group.parentGroupId && !this.groups.has(group.parentGroupId)) {
      errors.push(`Parent group not found: ${group.parentGroupId}`);
    }

    // Check for self-reference
    if (group.groupId === group.parentGroupId) {
      errors.push('Group cannot be its own parent');
    }

    // Check max depth
    if (group.parentGroupId) {
      // Calculate depth based on parent's ancestors
      const parentAncestors = this.getAncestorGroups(group.parentGroupId);
      const depth = parentAncestors.length + 1; // +1 for the parent itself
      if (depth >= this.config.maxDepth) {
        errors.push(`Max depth exceeded: ${this.config.maxDepth}`);
      }
    }

    // Check if adding this group would create a cycle
    if (group.parentGroupId && this.dependencyGraph.wouldCreateCycle(group.groupId, group.parentGroupId)) {
      errors.push('Adding this group would create a cycle');
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  /**
   * Validate entire hierarchy
   */
  validateHierarchy(): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Check for cycles
    if (this.dependencyGraph.detectCycles().length > 0) {
      errors.push('Hierarchy contains cycles');
    }

    // Check for orphaned groups
    this.groups.forEach((group) => {
      if (group.parentGroupId && !this.groups.has(group.parentGroupId)) {
        errors.push(`Orphaned group: ${group.groupId} (parent ${group.parentGroupId} not found)`);
      }
    });

    // Check children consistency
    this.groups.forEach((group) => {
      group.children.forEach((childId) => {
        const child = this.groups.get(childId);
        if (!child) {
          warnings.push(`Group ${group.groupId} references non-existent child ${childId}`);
        } else if (child.parentGroupId !== group.groupId) {
          warnings.push(
            `Child ${childId} parent mismatch (expected ${group.groupId}, got ${child.parentGroupId})`
          );
        }
      });
    });

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  /**
   * Clear all groups
   */
  clear(): void {
    this.groups.clear();
    this.dependencyGraph.clear();
  }

  /**
   * Get number of groups
   */
  size(): number {
    return this.groups.size;
  }

  // Private helper methods

  /**
   * Build a group node for hierarchy tree
   */
  private buildGroupNode(group: ColumnGroup, parent: GroupNode | null, depth: number): GroupNode {
    const node: GroupNode = {
      group: { ...group },
      parent,
      children: [],
      depth,
    };

    const children = this.getChildGroups(group.groupId);
    node.children = children.map((child) => this.buildGroupNode(child, node, depth + 1));

    return node;
  }

  /**
   * Calculate level for a single group
   */
  private calculateGroupLevel(groupId: string): void {
    const group = this.groups.get(groupId);
    if (!group) {
      return;
    }

    if (!group.parentGroupId) {
      group.level = 0;
    } else {
      const ancestors = this.getAncestorGroups(groupId);
      group.level = ancestors.length;
    }

    // Recursively calculate for children
    group.children.forEach((childId) => this.calculateGroupLevel(childId));
  }

  /**
   * Recalculate levels for all groups
   */
  private recalculateAllLevels(): void {
    const rootGroups = this.getRootGroups();
    rootGroups.forEach((group) => this.calculateGroupLevel(group.groupId));
  }
}
