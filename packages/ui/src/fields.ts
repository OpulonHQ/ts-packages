/** Props every `Field/*` component shares; each wraps a `UFormField`. */
export interface FieldProps {
  /** Form state key; must match the schema path so `UForm` shows its errors. */
  name: string
  label?: string
  /** Below the label. */
  description?: string
  /** Below the control. */
  help?: string
  /** Next to the label, e.g. "Optional". */
  hint?: string
  /**
   * Not shown; screen readers read it in the control's description, e.g. the language of a
   * per-language field whose language a switch above already shows. Ignored next to `hint`.
   */
  srHint?: string
  placeholder?: string
  required?: boolean
  disabled?: boolean
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
}

export const srOnlyHint = { hint: 'sr-only' }

export interface SelectItem {
  label: string
  value: string | number
}

/** Toolbar buttons of `RichTextControl`; the format is restricted to these marks and nodes. */
export type RichTextButton =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'highlight'
  | 'image'
  | 'link'
  | 'bulletList'
  | 'orderedList'
  | 'h2'
  | 'h3'
  | 'blockquote'
  | 'undo'
  | 'redo'

/**
 * A toolbar tool that opens a list of named colours. It writes `data-color="name"` on a
 * `<mark>` (`highlight`) or a `<span>` (`textColor`), never a `style`. `preview` is a CSS
 * colour for the swatch and the editing area only.
 */
export interface RichTextColorTool {
  readonly format: 'highlight' | 'textColor'
  readonly colors: ReadonlyArray<{
    readonly name: string
    readonly label: string
    readonly preview: string
  }>
}

/** What the editing area shows for an image, which the model holds as `<img data-media="id">`. */
export interface RichTextImage {
  readonly src: string
  readonly alt: string
}

/** One entry of a `RichTextControl` toolbar. */
export type RichTextTool = RichTextButton | RichTextColorTool

export const defaultRichTextToolbar: ReadonlyArray<RichTextButton> = [
  'bold',
  'italic',
  'underline',
  'strike',
  'link',
  'bulletList',
  'orderedList',
  'h2',
  'h3',
  'blockquote',
  'undo',
  'redo',
]
