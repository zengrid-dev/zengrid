// ─── Re-export Core Renderers ───────────────────────────────────────────────

export {
  // Standard renderers
  TextRenderer,
  NumberRenderer,
  ImageRenderer,
  AdvancedCellRenderer,
  // Interactive renderers
  CheckboxRenderer,
  ProgressBarRenderer,
  ButtonRenderer,
  LinkRenderer,
  ChipRenderer,
  SelectRenderer,
  DropdownRenderer,
  // Date renderers
  DateRenderer,
  DateRangeRenderer,
  // DateTime suite renderers
  DatePickerRenderer,
  createDatePickerRenderer,
  TimePickerRenderer,
  createTimePickerRenderer,
  DateTimePickerRenderer,
  createDateTimePickerRenderer,
  TimeRenderer,
  createTimeRenderer,
  DateTimeRenderer,
  createDateTimeRenderer,
  // Renderer infrastructure
  RendererRegistry,
} from '@zengrid/core';

export type {
  NumberRendererOptions,
  ImageRendererOptions,
  AdvancedCellRendererOptions,
  CompositeElement,
  ConditionalStyle,
  CheckboxRendererOptions,
  ProgressBarRendererOptions,
  LinkRendererOptions,
  ButtonRendererOptions,
  ChipRendererOptions,
  Chip,
  SelectRendererOptions,
  SelectOption,
  DropdownRendererOptions,
  DateRendererOptions,
  DateRangeRendererOptions,
  DatePickerRendererOptions,
  TimePickerRendererOptions,
  DateTimePickerRendererOptions,
  TimeRendererOptions,
  DateTimeRendererOptions,
} from '@zengrid/core';

// ─── Re-export Core Header Renderers ────────────────────────────────────────

export {
  TextHeaderRenderer,
  SortableHeaderRenderer,
  FilterableHeaderRenderer,
  CheckboxHeaderRenderer,
  IconHeaderRenderer,
} from '@zengrid/core';

export type { ResolvedHeaderConfig } from '@zengrid/core';

// ─── Re-export Core Editors ─────────────────────────────────────────────────

export {
  TextEditor,
  CheckboxEditor,
  DropdownEditor,
  DateEditor,
  DateRangeEditor,
  TimeEditor,
  DateTimeEditor,
  EditorManager,
} from '@zengrid/core';

export type {
  TextEditorOptions,
  CheckboxEditorOptions,
  DropdownEditorOptions,
  DropdownOption,
  DateEditorOptions,
  DateRangeEditorOptions,
  TimeEditorOptions,
  DateTimeEditorOptions,
  EditorManagerOptions,
} from '@zengrid/core';

// ─── Re-export Core Plugins ─────────────────────────────────────────────────

export {
  createCorePlugin,
  createSortPlugin,
  createFilterPlugin,
  createSelectionPlugin,
  createEditingPlugin,
  createKeyboardPlugin,
  createClipboardPlugin,
  createUndoRedoPlugin,
  createDevToolsConnector,
  createAsyncSortPlugin,
  createAsyncFilterPlugin,
  createFilterUIPlugin,
  createLifecyclePlugin,
  PluginHost,
  GridApiImpl,
} from '@zengrid/core';

export type {
  CorePluginOptions,
  SortPluginOptions,
  FilterPluginOptions,
  SelectionPluginOptions,
  EditingPluginOptions,
  KeyboardPluginOptions,
  ClipboardPluginOptions,
  UndoRedoPluginOptions,
  DevToolsConnectorOptions,
  AsyncSortPluginOptions,
  AsyncFilterPluginOptions,
  FilterUIPluginOptions,
  LifecyclePluginOptions,
} from '@zengrid/core';

// ─── Re-export Theming ──────────────────────────────────────────────────────

export {
  applyTheme,
  removeTheme,
  themeToCSSVariables,
  registerTheme,
  getTheme,
  hasTheme,
  listThemes,
  getAllThemes,
  unregisterTheme,
  ThemeBuilder,
  createTheme,
  lighten,
  darken,
  alpha,
  // Theme presets
  lightTheme,
  darkTheme,
  materialTheme,
  githubTheme,
  nordTheme,
  draculaTheme,
  oneDarkTheme,
  solarizedTheme,
} from '@zengrid/core';

export type {
  ZenGridTheme,
  PartialTheme,
  ThemeColors,
  ThemeTypography,
  ThemeSpacing,
  ThemeBorders,
  ThemeShadows,
  ThemeTransitions,
} from '@zengrid/core';
