use ndata::dataobject::DataObject;
use ndata::dataarray::DataArray;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    use std::panic;
    for p in ["id", "chat"] {
        if !o.has(p) {
            let mut e = DataObject::new();
            e.put_string("status", "err");
            e.put_string("msg", &format!("missing required parameter: {}", p));
            let mut result_obj = DataObject::new();
            result_obj.put_object("a", e);
            return result_obj;
        }
    }
    let ax = panic::catch_unwind(panic::AssertUnwindSafe(|| {
        let arg_0: String = o.get_string("id");
        let arg_1: DataArray = o.get_array("chat");
        save_chat(arg_0, arg_1)
    }));
    match ax {
        Ok(ax) => {
            let mut result_obj = DataObject::new();
    result_obj.put_object("a", ax);
            result_obj
        }
        Err(err) => {
            let mut err_obj = DataObject::new();
            err_obj.put_string("status", "err");

            let msg = if let Some(s) = err.downcast_ref::<&str>() {
                s.to_string()
            } else if let Some(s) = err.downcast_ref::<String>() {
                s.clone()
            } else {
                "Unknown panic occurred".to_string()
            };

            err_obj.put_string("msg", &msg);
            // Wrapped in the same `a` envelope a successful return uses.
            // Unwrapped, callers that unpack the envelope (newbound's
            // format_result, for one) report an opaque 500 — "Not an object:
            // DString(\"err\")" — instead of this message.
            let mut result_obj = DataObject::new();
            result_obj.put_object("a", err_obj);
            result_obj
        }
    }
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
