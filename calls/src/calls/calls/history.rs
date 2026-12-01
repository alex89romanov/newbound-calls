use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    use std::panic;
    for p in ["peer"] {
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
        let arg_0: String = o.get_string("peer");
        history(arg_0)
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

pub fn history(peer: String) -> DataObject {
if !peer.is_empty() && !valid_peer(&peer) { return reply_err("not a peer id"); }
if !peer.is_empty() {
  let mut changed = false;
  for r in history_rows() {
    if r.try_get_string("peer").unwrap_or_default() == peer && !r.try_get_boolean("seen").unwrap_or(true) { changed = true; break; }
  }
  if changed {
    edit_history(|rows| for r in rows.iter_mut() {
      if r.try_get_string("peer").unwrap_or_default() == peer { r.put_boolean("seen", true); }
    });
    let mut d = DataObject::new();
    d.put_string("peer", &peer);
    fire_event("calls", "HISTORY", d);
  }
}
let mut out = DataArray::new();
for r in history_rows() {
  let p = r.try_get_string("peer").unwrap_or_default();
  if !peer.is_empty() && p != peer { continue; }
  let mut o = r.clone();
  o.put_string("name", &peer_name(&p));
  out.push_object(o);
}
reply_list(out)

}
