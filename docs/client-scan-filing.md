# Filing an existing quotation, delivery receipt or billing statement

Administrators can open **Document Tracking → Documents → Scan**. Each upload should contain one document, up to 12 pages. Keep separate quotes, DRs and statements in separate uploads.

1. Capture photos or choose files. Crop, rotate and reorder pages before selecting **Read & file**.
2. Check the client under **CLIENT** on a quote or DR, or beside **BILL TO** on a statement. Verify the printed number and date. Check the customer ID against the paper. Dates with an uncertain day and month stay blank.
3. Select **Find client**. The lookup checks names, current customer codes, older customer IDs and existing document numbers. An unmatched ID must be corrected or cleared before choosing a different client. Review the address, especially for similar branch names. If necessary, check **Procurement Management → Procuring Entities** before adding a new client.
4. Confirm all pages belong to the selected client, check the confidentiality setting and select **File scan**. A client attachment can be visible across warehouses to staff with access to the client and attachments. Use the project's Documents area for project-specific evidence.
5. Open **Documents → Scans** to search by client, current customer ID or printed number. Select the client name to preview the attachment, upload a new PDF version, or manage its archive status.

Filing creates a client attachment and a scan index entry together. It does not issue a document, generate a billing draft or move stock. The original business templates stay in place. The combination of client, type and printed reference is reserved even when archived. Differences in punctuation, spaces and case generally count as the same reference. Check older unindexed attachments separately before filing.

## File handling

A single PDF filed without edits is stored byte for byte, with a descriptive filename. It must fit the server's attachment limit. Editing, merging or scanning photos creates an image PDF. Retain any signed original separately if you edit its pages. **Save PDF** creates a local download. **Use PDF** in the standard attachment panel stages a file for a separate upload.

Reading happens in the browser. The app checks embedded PDF text first and can use an English OCR worker on local images. It sends the reviewed lookup fields to the application's API when you search. Only **File scan** uploads the reviewed copy in this workflow. If recognition is unavailable or text is handwritten, use **Enter manually**.

## Installation

Deploy the paired backend with the `20261226_client_document_scans` migration and regenerate the Prisma client. Install the frontend dependencies from the lockfile. Vite serves the worker and model from `/ocr/v7/` and includes them in the production build. Keep these files available on the same origin. Camera access needs HTTPS or localhost.

## Company purchases

Use **Documents → Receipts** for purchases made by Cybence. The register requires the backend migrations through `20261228_receipt_edit_retries`. Sign in as an administrator, select **Scan receipts** and check the date, supplier and total on each page. Choose **One receipt per page** for a stack of separate purchases. Check **Save an image-only PDF** to keep the visible pages without embedded files, links or forms. Keep signed originals separately. The API also inspects client scans and their replacements for unsupported PDF content.

On the hosted site use **Choose files** or the camera. Direct printer control stays on the local development workstation. Refreshing or closing the tab discards unsaved scans. If the network drops during a save, retry in the same form before opening a new one.
