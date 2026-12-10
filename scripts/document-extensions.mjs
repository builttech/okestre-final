import Document from '@tiptap/extension-document'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import { TableKit } from '@tiptap/extension-table'
import { TaskList, TaskItem } from '@tiptap/extension-list'
import Placeholder from '@tiptap/extension-placeholder'
import Highlight from '@tiptap/extension-highlight'
import { docmostExtensions,docmostTableCells } from './docmost-editor.mjs'

// The document studio and Harness use the same schema and Markdown parser.
export function documentExtensions(placeholder="Digite / para inserir um bloco",rich=false) {
 return [StarterKit.configure({...(rich?{document:false}:{}),link:{openOnClick:false,autolink:true}}),
  ...(rich?[Document.extend({content:'block+ footnotes?'})]:[]),Markdown.configure({markedOptions:{gfm:true}}),TableKit.configure({table:{resizable:true},...(rich?{tableCell:false,tableHeader:false}:{})}),
  TaskList,TaskItem.configure({nested:true}),...(rich?[...docmostTableCells,...docmostExtensions()]:[Highlight]),
  Placeholder.configure({placeholder:({node})=>node.type.name==='heading'?'Título':placeholder})]
}
