-- Allow spreadsheet uploads (Excel, OpenDocument, CSV/TSV) alongside photos, PDFs and logs.
update storage.buckets
   set allowed_mime_types = array[
     'image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/gif', 'application/pdf',
     'text/plain', 'text/csv', 'text/tab-separated-values', 'application/zip', 'application/octet-stream',
     'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
     'application/vnd.ms-excel', 'application/vnd.ms-excel.sheet.macroEnabled.12',
     'application/vnd.oasis.opendocument.spreadsheet']
 where id = 'files';
