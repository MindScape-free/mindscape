from app.files import valid_file

def test_file_validation():
    assert valid_file(b"%PDF-1.7","application/pdf")
    assert valid_file(b"hello","text/plain")
    assert not valid_file(b"<svg/>","image/png")
    assert not valid_file(b"\x00","text/plain")
    assert not valid_file(b"","application/pdf")
