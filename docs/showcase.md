# Five blocks of membership

**Recorded local Wasm example · separate from live read-only Mainnet data**

Start [showcase mode](../README.md#run-the-showcase-locally). The public view uses a fixed local recording. To run an edited workflow yourself, use the full lab instructions below.

1. Open **Templates** and choose **Membership expiry**. In **Studio**, inspect the grant and expiry operations. Both use record 0.
2. Open **Scheduler** to adjust the interval, number of cycles and maximum calls. Inspect the unsigned draft. The public view cannot submit it.
3. Follow **Explore five recorded receipts** into **Observatory**. The first wake is scheduled at lab block 4 for block 9. The grant runs at 9 and the expiry operation runs at 14. The recording ends at 16.
4. In **Archive**, filter for Done and expand the receipt. Compare the bytes with the decoded fields. Export the matching history as JSON.

![Local membership schedule](../reports/views/example-scheduler.jpg)
![Recorded local receipts in Observatory](../reports/views/example-observatory.jpg)
![Decoded local receipt in Archive](../reports/views/example-archive.jpg)

## Run a fresh session in the local lab

1. Start the [native workspace](../README.md) and open [Templates](http://localhost:3000/#templates). Select **Membership expiry**. Inspect how the grant leads to the expiry check.
2. In Scheduler, use a fresh local session, a five-block interval and 300 billion lab gas. Choose **Schedule locally**. Advance five blocks, then read record 0. Membership is active.
3. Advance another five blocks and read again. The membership has expired. Open the local timeline and inspect the two dispatches and final Done receipt.
4. Explain the recovery path. An underfunded wake can require a funded resume. An uncertain target result requires reconciliation before replacement.

This walkthrough uses compiled Wasm in gTest. Blocks advance on input. [Local checks](../reports/rc.md) and [testnet commissioning](release.md) describe the evidence boundary.
