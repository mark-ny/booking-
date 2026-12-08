# Run a first booking

Use the fictional Reeds House venue for rehearsal. Its instructions are marked **TEST ONLY**. Use two browser windows: one guest window and one staff window. All amounts below are pretend KES.

1. **Submit the enquiry.** In the guest window open `/v/reeds-house`, choose **Request a quote**, and enter a name, a fictitious contact, an event type, 30 guests and future start/end times. Use the following day as the end date for an overnight event. Choose **Send enquiry**. The guest sees a receipt while the calendar remains open.
2. **Open the booking file.** At `/staff`, sign in with an approved email and its code. Select the new enquiry under **Enquiries & bookings**. For a phone call, walk-in or WhatsApp request, use **Staff tools → Add offline enquiry** and follow the same steps.
3. **Issue a quote and hold.** Choose **Garden gathering** at KES 35,000. Add `Lighting | 250.50` on one line, set a KES 5,000 deposit, enter cancellation terms and choose an expiry earlier than the event. Select **Hold until quote expiry** and issue the quote. The total should be **KES 35,250.50**. The shared calendar now shows the hold. A conflicting interval produces an error and leaves the prior state intact.
4. **Deliver the private link.** In the test, copy **Private quote link** into the guest window. During authorized venue operations, staff can edit the WhatsApp text, open WhatsApp, choose the intended recipient and send it themselves. Anyone who receives the link can view this quote. **Replace private link** revokes the previous link immediately.
5. **Report the deposit.** In the guest window enter fictitious reference `DEMO000123` and amount `5000`. Staff can also record a reported payment from the booking file. A report leaves the reservation unconfirmed.
6. **Verify and confirm.** Refresh the staff desk. Open **Payment verification** and compare with the venue’s own ledger. For rehearsal, use the fake ledger entry `DEMO000123 / KES 5,000`. Enter both ledger fields and choose **Verify against venue records**. Then choose **Confirm verified booking**. Refresh the guest quote. It should show **confirmed**, KES 5,000 verified and **KES 30,250.50** due.
7. **Close the file.** Report and verify later instalments against the same quote. After the event ends, use **Mark event completed**. The booking history records the staff actions.

## Exceptions at the desk

| Situation | Staff action |
| --- | --- |
| Guest changes package or terms | Revise the quote. Share the new version. Superseded links reject payment reports. |
| Wrong receipt number or amount | Recheck the venue ledger. Reject an incorrect claim with a reason. Only approve a corrected amount after checking it. Partial deposits below the required net amount keep confirmation unavailable. |
| Duplicate reference | Inspect booking history and the original receipt before acting. Reject a wrongly attributed report only after checking the venue record. |
| Hold expires before verification | Verify any money actually received. Contact the guest and check the calendar. For an agreed booking at the original time, tick the rebooking acknowledgement and confirm. If another booking blocks the time, agree another interval, choose **Revise quote and hold → Change to another agreed time**, and issue the new hold. Verified receipts stay with the booking. Alternatively handle the refund externally. |
| Venue is unavailable for maintenance | Add a manual block for the space and interval. Use **Release block** when the space becomes available. |
| Cancellation or refund | Record cancellation and the reason to release the slot and revoke the link. Process any refund outside the booking system. Log the amount already refunded and why. Keep the external transaction record with the venue. |
| Another person received a valid quote link | Use **Replace private link** and give the current link to the intended guest. |

The upcoming calendar and booking files are staff-only. A platform administrator who only provisions venues cannot inspect guests or payments. Pilot setup and monthly support charges are billed separately from venue receipts.
