# ReclaimAI judge demo

**Production URL** https://reclaim-ai-seven.vercel.app

**Submission repository** https://github.com/rakshithapandillap-hash/ReclaimAI.git

The guided demo uses two password-free fictional identities in a browser-isolated workspace.

| Identity | Role |
| --- | --- |
| Maya Chen | Claimant and lost-item reporter |
| Jordan Reed | Finder and handover approver |

Both identities are available through **Demo identity** after selecting **Try the guided demo**. The demo loads six lost reports and six found reports with locally generated fictional images. It runs matching for the black bottle case on first load. The other catalogue items show examples of closely related, partial and unrelated reports without model requests during seeding.

## Three-minute walkthrough

1. **0:00–0:45 — Open the case.** Open the production URL in a private Chrome window. Choose **Try the guided demo**. Use **Browse sample reports** to show the listings, then **Overview → Open bottle match** to show the photo comparison, description score, library locations and timestamps. Mention the actual model or deterministic label shown on screen.
2. **0:45–1:30 — Verify as Maya.** Select **Start verification** and expand **Fictional demo answers**. Enter `Pine Trail 07` for the engraving and `Yellow chevrons` for the tape pattern. Submit the answers. Maya can see that the claim awaits finder review.
3. **1:30–2:15 — Approve as Jordan.** Switch **Demo identity** to Jordan. Open the bottle match, choose **Approve claim**, and schedule a public meeting for a future date and time.
4. **2:15–3:00 — Complete the return.** Switch to Maya and reopen the match to generate the recovery code. Copy it, switch to Jordan, reopen the match and enter the code. Choose **Confirm returned**. Show the **Recovered** timeline and **My reports → Recovery history**.

For a quick live check after deployment, verify `/api/health` reports Firestore and `/api/config` shows the demo enabled and Gemini configured. A newly seeded **Gemini-assisted** match proves that generation succeeded. A **Deterministic** match remains usable for the recovery demo and should be described as fallback.

See [Vercel configuration and release commands](VERCEL.md).
