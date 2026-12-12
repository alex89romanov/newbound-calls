use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &[], || {
        active()
    })
}

pub fn active() -> DataObject {
let mut out = DataArray::new();
for c in with_calls(|v| v.clone()) { if c.state != "ended" { out.push_object(call_object(&c, false)); } }
reply_list(out)

}
