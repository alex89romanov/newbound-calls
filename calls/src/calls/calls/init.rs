use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(_: DataObject) -> DataObject {
    use std::panic;
    let ax = panic::catch_unwind(panic::AssertUnwindSafe(|| {
        init()
    }));
    match ax {
        Ok(ax) => {
            let mut result_obj = DataObject::new();
    result_obj.put_string("a", &ax);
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

pub fn init() -> String {
start_reaper();
let store = DataStore::new();
let mut d = if store.exists("runtime", "controls_available") { store.get_data("runtime", "controls_available").get_object("data") } else { DataObject::new() };
if !d.has("calls:tile") {
  d.put_object("calls:tile", DataObject::from_string("{\"title\":\"Call\",\"type\":\"calls:tile\",\"big\":false,\"position\":\"inline\",\"groups\":[\"admin\"]}"));
  let mut rec = DataObject::new();
  rec.put_string("id", "controls_available");
  rec.put_object("data", d);
  rec.put_string("username", "system");
  rec.put_int("time", time());
  rec.put_array("readers", DataArray::new());
  rec.put_array("writers", DataArray::new());
  store.set_data("runtime", "controls_available", rec);
}
"OK".to_string()

}
