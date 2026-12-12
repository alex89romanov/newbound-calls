use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["id", "answer", "nn_session"], || {
        let arg_0: String = o.get_string("id");
        let arg_1: String = o.get_string("answer");
        let arg_2: DataObject = o.get_object("nn_session");
        answered(arg_0, arg_1, arg_2)
    })
}

pub fn answered(id: String, answer: String, nn_session: DataObject) -> String {
let peer = caller(&nn_session);
if answer.is_empty() || answer.len() > MAX_SDP { panic!("bad answer"); }
let sdp = answer.clone();
let c = update(&id, |c| {
  if c.peer == peer && c.dir == "out" && c.state == "ringing" {
    c.answer = sdp; c.state = "live".into(); c.started = time();
  }
});
match c {
  Some(c) if c.peer == peer && c.dir == "out" && c.state == "live" && c.answer == answer => { nudge(&c); "OK".to_string() }
  _ => panic!("no such call"),
}

}
