let mut out = DataArray::new();
for c in with_calls(|v| v.clone()) { if c.state != "ended" { out.push_object(call_object(&c, false)); } }
reply_list(out)
