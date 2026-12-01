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
        check(arg_0)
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

pub fn check(peer: String) -> DataObject {
if !valid_peer(&peer) { return reply_err("not a peer id"); }
let mut o = DataObject::new();
match remote(&peer, "hello", DataObject::new()) {
  Ok(m) => {
    let parts: Vec<&str> = m.split(' ').collect();
    if parts.first() != Some(&"calls") {
      o.put_string("state", "not_installed");
    } else {
      o.put_string("state", if parts.get(2) == Some(&"busy") { "busy" } else { "ok" });
      o.put_string("version", parts.get(1).unwrap_or(&""));
    }
  }
  Err(e) => {
    if e.starts_with("error") { o.put_string("state", "error"); o.put_string("detail", &e); }
    else { o.put_string("state", &e); }
  }
}
reply_obj(o)

}
