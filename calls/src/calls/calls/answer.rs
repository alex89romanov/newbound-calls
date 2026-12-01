use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    use std::panic;
    for p in ["id", "sdp", "tab"] {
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
        let arg_1: String = o.get_string("sdp");
        let arg_2: String = o.get_string("tab");
        answer(arg_0, arg_1, arg_2)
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

pub fn answer(id: String, sdp: String, tab: String) -> DataObject {
if sdp.is_empty() || sdp.len() > MAX_SDP || tab.is_empty() || tab.len() > 64 { return reply_err("bad answer"); }
let (s, t) = (sdp.clone(), tab.clone());
let claimed = update(&id, |c| {
  if c.dir == "in" && c.state == "ringing" && c.tab.is_empty() {
    c.tab = t; c.answer = s; c.state = "live".into(); c.started = time();
  }
});
let c = match claimed {
  Some(c) if c.tab == tab && c.state == "live" => c,
  Some(c) if c.state == "live" => return reply_err("This call was answered on another tab."),
  _ => return reply_err("That call has ended."),
};
let mut d = DataObject::new();
d.put_string("id", &id);
d.put_string("answer", &sdp);
match remote(&c.peer, "answered", d) {
  Ok(m) if m == "OK" => { nudge(&c); reply_obj(call_object(&c, false)) }
  _ => {
    update(&id, |c| { c.started = 0; });
    finish(&id, "cancelled");
    reply_err("The call ended before it could connect.")
  }
}

}
