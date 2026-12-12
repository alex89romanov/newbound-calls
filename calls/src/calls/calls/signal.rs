use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["id", "sigtype", "sdp"], || {
        let arg_0: String = o.get_string("id");
        let arg_1: String = o.get_string("sigtype");
        let arg_2: String = o.get_string("sdp");
        signal(arg_0, arg_1, arg_2)
    })
}

pub fn signal(id: String, sigtype: String, sdp: String) -> DataObject {
if (sigtype != "offer" && sigtype != "answer") || sdp.is_empty() || sdp.len() > MAX_SDP { return reply_err("bad signal"); }
let c = match find(&id) { Some(c) if c.state == "live" => c, _ => return reply_err("That call has ended.") };
let mut d = DataObject::new();
d.put_string("id", &id);
d.put_string("sigtype", &sigtype);
d.put_string("sdp", &sdp);
match remote(&c.peer, "remote_signal", d) {
  Ok(m) if m == "OK" => reply_obj(call_object(&c, false)),
  Ok(_) => reply_err("The other side did not take it."),
  Err(e) => reply_err(&e),
}

}
