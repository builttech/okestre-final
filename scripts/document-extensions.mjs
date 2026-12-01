import StarterKit from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import { TableKit } from '@tiptap/extension-table'
import { TaskList, TaskItem } from '@tiptap/extension-list'
import Placeholder from '@tiptap/extension-placeholder'
import Highlight from '@tiptap/extension-highlight'

// The document studio and Harness use the same schema and Markdown parser.
export function documentExtensions(placeholder="Digite / para inserir um bloco") {
 return [StarterKit.configure({link:{openOnClick:false,autolink:true}}),
  Markdown.configure({markedOptions:{gfm:true}}),TableKit.configure({table:{resizable:true}}),
  TaskList,TaskItem.configure({nested:true}),Highlight,
  Placeholder.configure({placeholder:({node})=>node.type.name==='heading'?'Título':placeholder})]
}
