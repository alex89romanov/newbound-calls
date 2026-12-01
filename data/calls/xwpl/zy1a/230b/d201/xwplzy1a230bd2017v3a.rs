match find(&id) { Some(c) => reply_obj(call_object(&c, true)), None => reply_err("That call has ended.") }
