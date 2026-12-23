# SafePin Security Specification (Payload-First TDD)

## 1. Data Invariants
1. A user profile at `/users/{userId}` can only be read or modified by the authenticated owner (`request.auth.uid == userId`).
2. A location request at `/locationRequests/{requestId}` starts with `status == 'pending'`, `responderId == ''`, and NO GPS coordinates (`lat`, `lng`, `accuracy`, `address`).
3. Only the authenticated `requesterId` can create a request with `requesterId == request.auth.uid` and `createdAt == request.time`.
4. Only a signed-in user opening a specific request ID can `get` it while `responderId == ''` (or once they are `requesterId`/`responderId`). Unscoped `list` queries are strictly restricted to documents where `resource.data.requesterId == request.auth.uid || resource.data.responderId == request.auth.uid`.
5. Coordinates (`lat`, `lng`, `accuracy`, `address`, `locationUpdatedAt`) can ONLY be written by the authenticated `responderId` when `status == 'accepted'`.
6. Once a request reaches a terminal status (`rejected`, `stopped`, `expired`), no further updates are permitted.
7. Notifications at `/notifications/{notificationId}` can only be read/updated/deleted by `recipientId == request.auth.uid`, and `create` requires `senderId == request.auth.uid` plus a matching existing `locationRequests/{requestId}` document.

## 2. The "Dirty Dozen" Attack Payloads (All Must Yield PERMISSION_DENIED)
1. **Unauthenticated read** of `/locationRequests/req_abc123` -> DENIED
2. **Identity spoofing on create**: `requesterId: "victim_uid"` != `auth.uid` -> DENIED
3. **Pre-filled GPS on pending request create**: `{ status: "pending", lat: 13.62, lng: 79.41 }` -> DENIED
4. **Shadow/ghost field injection**: `{ ..., isAdmin: true }` -> DENIED
5. **Unverified email write**: `auth.token.email_verified == false` -> DENIED
6. **Client-forged timestamp**: `createdAt: "2020-01-01T00:00:00Z"` != `request.time` -> DENIED
7. **PII blanket read**: User B calling `get /users/userA` -> DENIED
8. **Blanket list scraping**: User C calling `list /locationRequests` without owner/responder filter -> DENIED
9. **Unauthorized location hijack**: Requester trying to write `lat`/`lng` onto a responder's request -> DENIED
10. **Coordinate write before consent**: Responder trying to write `lat`/`lng` while `status == 'pending'` -> DENIED
11. **Terminal state resurrection**: Responder changing `status: 'stopped'` back to `'accepted'` -> DENIED
12. **Oversized ID poisoning**: `create /locationRequests/<1500-char-id>` -> DENIED
