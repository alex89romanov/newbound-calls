use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["id", "notes"], || {
        let arg_0: String = o.get_string("id");
        let arg_1: String = o.get_string("notes");
        notes_row(arg_0, arg_1)
    })
}

pub fn notes_row(id: String, notes: String) -> DataObject {
let ok_id = |s: &str| !s.is_empty() && s.len() <= 80 && !s.starts_with('.') && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.');
if !ok_id(&id) { return reply_err("bad id"); }
if !notes.is_empty() && !ok_id(&notes) { return reply_err("bad notes id"); }
let (saved, pending) = mark_notes(&id, &notes);
let mut o = DataObject::new();
o.put_boolean("saved", saved);
o.put_boolean("pending", pending);
reply_obj(o)

}
