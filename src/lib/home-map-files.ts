export const SINGLE_MAP_FILE_ACCEPT = "application/pdf,.pdf,image/*,text/*,.txt,.md,.csv";
export const MULTI_MAP_FILE_ACCEPT = SINGLE_MAP_FILE_ACCEPT + ",.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export function classifySingleMapFile(
    file: Pick<File, "name" | "type">,
): "pdf" | "image" | "text" | null {
    const type = file.type.toLowerCase();
    if (type.startsWith("image/")) return "image";
    if (type === "application/pdf") return "pdf";
    if (type.startsWith("text/")) return "text";
    if (!type || type === "application/octet-stream") {
        if (/\.pdf$/i.test(file.name)) return "pdf";
        if (/\.(txt|md|csv)$/i.test(file.name)) return "text";
    }
    return null;
}
