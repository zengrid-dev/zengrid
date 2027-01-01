import { RingBuffer } from '../ring-buffer';
import type { ICommand, ICommandStack, ICommandStackOptions } from './command-stack.interface';

/**
 * CommandStack backed by RingBuffer for true O(1) execute/evict/undo/redo.
 */
export class CommandStack implements ICommandStack {
  private undoStack: RingBuffer<ICommand>;
  private redoStack: ICommand[] = [];
  private readonly maxSize: number;

  constructor(options: ICommandStackOptions = {}) {
    this.maxSize = options.maxSize ?? 100;
    if (this.maxSize < 1) {
      throw new Error('maxSize must be at least 1');
    }
    this.undoStack = new RingBuffer<ICommand>(this.maxSize);
  }

  execute(command: ICommand): void {
    if (!command) {
      throw new Error('Command cannot be null or undefined');
    }
    command.execute();
    this.undoStack.push(command);
    this.redoStack.length = 0;
  }

  undo(): boolean {
    if (this.undoStack.isEmpty()) return false;
    const command = this.undoStack.pop()!;
    command.undo();
    this.redoStack.push(command);
    return true;
  }

  redo(): boolean {
    if (this.redoStack.length === 0) return false;
    const command = this.redoStack.pop()!;
    if (command.redo) {
      command.redo();
    } else {
      command.execute();
    }
    this.undoStack.push(command);
    return true;
  }

  canUndo(): boolean {
    return !this.undoStack.isEmpty();
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  clear(): void {
    this.undoStack.clear();
    this.redoStack.length = 0;
  }

  getUndoCount(): number {
    return this.undoStack.size();
  }

  getRedoCount(): number {
    return this.redoStack.length;
  }

  getUndoHistory(): string[] {
    const history: string[] = [];
    this.undoStack.forEach((cmd, idx) => {
      history.push(cmd.description ?? `Command ${idx + 1}`);
    });
    return history;
  }

  getRedoHistory(): string[] {
    return this.redoStack.map((cmd, idx) => cmd.description ?? `Command ${idx + 1}`);
  }
}
