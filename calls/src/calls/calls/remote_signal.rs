use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["id", "sigtype", "sdp", "nn_session"], || {
        let arg_0: String = o.get_string("id");
        let arg_1: String = o.get_string("sigtype");
        let arg_2: String = o.get_string("sdp");
        let arg_3: DataObject = o.get_object("nn_session");
        remote_signal(arg_0, arg_1, arg_2, arg_3)
    })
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
