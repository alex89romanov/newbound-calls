use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(_: DataObject) -> DataObject {
    use std::panic;
    let ax = panic::catch_unwind(panic::AssertUnwindSafe(|| {
        peers()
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

pub fn peers() -> DataObject {
let rows = history_rows();
let mut out = DataArray::new();
for p in peer_list() {
  let id = p.try_get_string("id").unwrap_or_default();
  if !valid_peer(&id) { continue; }
  let groups = peer_groups(&id);
  let admin = groups.iter().any(|g| g == "admin");
  let mut o = DataObject::new();
  o.put_string("id", &id);
  o.put_string("name", &p.try_get_string("name").unwrap_or(id.clone()));
  o.put_boolean("connected", p.try_get_boolean("connected").unwrap_or(false));
  o.put_boolean("admin", admin);
  o.put_boolean("allow", admin || groups.iter().any(|g| g == "calls"));
  let mut missed = 0;
  let mut last: Option<DataObject> = None;
  for r in rows.iter() {
    if r.try_get_string("peer").unwrap_or_default() != id { continue; }
    if last.is_none() { last = Some(brief(r)); }
    if r.try_get_string("result").unwrap_or_default() == "missed" && !r.try_get_boolean("seen").unwrap_or(true) { missed += 1; }
  }
  if let Some(l) = last { o.put_object("last", l); }
  o.put_int("missed", missed);
  out.push_object(o);
}
reply_list(out)

}
