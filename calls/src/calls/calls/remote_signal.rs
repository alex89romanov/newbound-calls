use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    use std::panic;
    for p in ["id", "sigtype", "sdp", "nn_session"] {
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
        let arg_1: String = o.get_string("sigtype");
        let arg_2: String = o.get_string("sdp");
        let arg_3: DataObject = o.get_object("nn_session");
        remote_signal(arg_0, arg_1, arg_2, arg_3)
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

pub fn remote_signal(id: String, sigtype: String, sdp: String, nn_session: DataObject) -> String {
let peer = caller(&nn_session);
if (sigtype != "offer" && sigtype != "answer") || sdp.is_empty() || sdp.len() > MAX_SDP { panic!("bad signal"); }
let (t, s) = (sigtype.clone(), sdp.clone());
let c = update(&id, |c| {
  if c.peer == peer && c.state == "live" { c.sig_type = t; c.sig_sdp = s; c.sig_n += 1; }
});
match c {
  Some(c) if c.peer == peer && c.state == "live" && c.sig_sdp == sdp => { nudge(&c); "OK".to_string() }
  _ => panic!("no such call"),
}

}
