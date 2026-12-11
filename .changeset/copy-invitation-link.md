---
'@opulonjs/users': minor
---

A user manager can hand an invitation link to the invitee without email: each row of "Open invitations" on the Users screen has a "Copy link" action, backed by `POST /invitations/:id/link` (`users.manage`) and `Users.invitationLink(id)`. Only the token's hash is stored, so the action issues a new link for the same address and roles and returns it once as `{ id, link }`; no email is sent and the old link stops working. The link is never in `GET /invitations` or the audit log, which records the new `users.invitation_link_copied` action. When the browser refuses the clipboard the screen shows the link once to copy by hand. A manager cannot copy the link of an invitation that grants a role they may not grant. No migration.
