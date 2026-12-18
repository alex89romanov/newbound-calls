match rec_piece(&file, seq, at, &data) { Ok(o) => reply_obj(o), Err(e) => reply_err(&e) }
