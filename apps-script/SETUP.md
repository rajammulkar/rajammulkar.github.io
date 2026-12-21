# Booking backend setup (about 15 minutes, done by Rajam)

The website never sees the spreadsheet. A small script inside the sheet reads it privately and hands the website only the class list. Do these steps while signed in to Rajam's Google account.

## 1. Prepare the sheet

1. Open the class schedule in Google Drive. If it is an Excel file (.xlsx), choose **File > Save as Google Sheets**. The script cannot read .xlsx directly.
2. Keep the sheet **private**. Do not share it or publish it to the web.
3. Rename the first tab to `Classes`, with this header row in row 1 (order does not matter, names do):

   `Class | Date | Time | Duration | Location | Spots | Price | Description`

   Use real dates and times (format the cells as Date and Time). `Spots` is the capacity; leave it blank for unlimited.
4. Add a second tab named `Bookings` with this header row:

   `Timestamp | ClassID | Class | Date | Time | Name | Email | Spots | Notes`

## 2. Add the script

1. In the sheet, choose **Extensions > Apps Script**.
2. Replace the contents of `Code.gs` with the file `apps-script/Code.gs` from the website repo.
3. Click **Save**.

## 3. Deploy it

1. Click **Deploy > New deployment > Web app**.
2. Set **Execute as: Me** and **Who has access: Anyone**.
3. Click **Deploy** and approve the permission prompts (read the sheet, send email).
4. Copy the **Web app URL** (it ends in `/exec`).

"Anyone" lets the website call the script. It does not open the sheet. Visitors can see only what the script returns: the upcoming class list and remaining spots.

## 4. Connect the website

Paste the Web app URL into `API_URL` at the top of `book.js` and push the site.

## Notes

- Booking emails go to the Google account that owns the sheet. Google limits consumer accounts to about 100 emails per day.
- After you edit `Code.gs`, choose **Deploy > Manage deployments > Edit > New version** so the change goes live.
- The script does not email visitors a confirmation. That would let strangers use the form to send email to any address.
