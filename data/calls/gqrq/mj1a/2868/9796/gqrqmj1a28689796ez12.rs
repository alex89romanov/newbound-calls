match rec_remove(&file) { Ok(()) => reply_ok(Data::DNull), Err(e) => reply_err(&e) }
