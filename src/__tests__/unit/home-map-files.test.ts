import { classifySingleMapFile, MULTI_MAP_FILE_ACCEPT, SINGLE_MAP_FILE_ACCEPT } from "@/lib/home-map-files";

test.each([
    ["notes.txt", "text/plain", "text"],
    ["notes.md", "", "text"],
    ["table.csv", "application/octet-stream", "text"],
    ["paper.PDF", "", "pdf"],
    ["paper.pdf", "application/pdf", "pdf"],
    ["photo.png", "image/png", "image"],
    ["data.zip", "application/zip", null],
    ["unknown.bin", "", null],
    ["tricky.txt", "application/zip", null],
    ["document.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", null],
])("classifies %s (%s) as %s", (name, type, expected) => {
    expect(classifySingleMapFile({ name, type })).toBe(expected);
});

test("only the combine picker advertises Word files", () => {
    expect(SINGLE_MAP_FILE_ACCEPT).not.toContain(".docx");
    expect(MULTI_MAP_FILE_ACCEPT).toContain(".docx");
});
