use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["nn_session"], || {
        let arg_0: DataObject = o.get_object("nn_session");
        hello(arg_0)
    })
}

pub fn hello(nn_session: DataObject) -> String {
let _peer = caller(&nn_session);
start_reaper();
format!("calls {} {}", VERSION, if busy("") { "busy" } else { "idle" })

}
