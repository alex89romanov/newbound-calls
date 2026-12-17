use ndata::dataobject::DataObject;
use ndata::dataarray::DataArray;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["id", "chat"], || {
        let arg_0: String = o.get_string("id");
        let arg_1: DataArray = o.get_array("chat");
        save_chat(arg_0, arg_1)
    })
}

pub fn save_chat(id: String, chat: DataArray) -> DataObject {
if !settings_obj().get_boolean("save_chat") { let mut o = DataObject::new(); o.put_boolean("saved", false); return reply_obj(o); }
let mut clean = DataArray::new();
for m in chat.objects().into_iter().take(MAX_CHAT) {
  if !m.is_object() { continue; }
  let m = m.object();
  let t: String = m.try_get_string("t").unwrap_or_default().chars().take(MAX_CHAT_TEXT).collect();
  if t.is_empty() { continue; }
  let mut x = DataObject::new();
  x.put_boolean("me", m.try_get_boolean("me").unwrap_or(false));
  x.put_string("t", &t);
  x.put_int("at", m.try_get_int("at").unwrap_or(0));
  // Who said it, for a group call's chat (messages from me carry neither).
  let from = m.try_get_string("from").unwrap_or_default();
  if valid_peer(&from) { x.put_string("from", &from); }
  let name: String = m.try_get_string("name").unwrap_or_default().chars().take(80).collect();
  if !name.is_empty() { x.put_string("name", &name); }
  clean.push_object(x);
}
let mut found = false;
edit_history(|rows| for r in rows.iter_mut() {
  if r.try_get_string("id").unwrap_or_default() == id { r.put_array("chat", clean.clone()); found = true; break; }
});
let mut o = DataObject::new();
o.put_boolean("saved", found);
reply_obj(o)

}
