/** Client-side validation for user feedback only. Storage and RPC must enforce
 * their own authorization, size and type checks before accepting a PDF.
 */
export const HANDBOOK_PDF_MAX_BYTES = 10_485_760;

export function validateHandbookPdf(file: Pick<File, 'name' | 'type' | 'size'>): string | null {
  if (!file.name.toLowerCase().endsWith('.pdf') || file.type !== 'application/pdf') {
    return '请选择 PDF 文件。';
  }
  if (!Number.isSafeInteger(file.size) || file.size <= 0 || file.size > HANDBOOK_PDF_MAX_BYTES) {
    return 'PDF 文件大小须大于 0，且不超过 10 MB。';
  }
  return null;
}
