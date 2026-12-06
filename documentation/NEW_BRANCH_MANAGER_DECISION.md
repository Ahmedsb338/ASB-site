# New Branch: Manager Name / Manager Staff ID: required owner decision

## Evidence from the existing invitation architecture (static review of migrations 0009, 0010 and the invite-user / accept-invitation Edge Functions)
- A Store Manager account is created only through an invitation: `svc_create_invitation(p_caller_auth, 'store_manager', data)` (0009).
- That function REQUIRES a valid email in the invitation data (`v_email` is validated and the call raises when it is missing or malformed) and creates the manager's `profiles` row with that email (`profiles.email` is mandatory and unique) in status 'invited'. The invitation row points at that profile (`invitations.profile_id NOT NULL`).
- The invitation token is delivered to that email; `accept-invitation` then creates the auth user and `svc_complete_invitation` writes the manager's login identity (`store_login_identities`, keyed by Store ID) and `profile_login_identities`.
- Manager Name and Manager Staff ID are both carried by the same invitation (full_name, staff_id).

## Conclusion
Creating AND inviting a manager in the same step as "New Branch" is not possible with Manager Name and Manager Staff ID alone: **a Manager Email field is technically required** by the existing invitation process. No email, identity or alternative authentication was invented, and the invitation architecture is unchanged.

## Current behavior
- New Branch creates the branch (Store ID / Login ID, Branch Name, Branch Address, Longitude, Latitude, Radius). The Manager Name and Manager Staff ID inputs are NOT shown on New Branch; the screen says the manager is assigned through Invitations.
- Edit Branch shows Manager Name and Manager Staff ID when the branch already has a manager and saves them with `rpc_update_store_manager` (never touches the Store ID or any login / invitation record).

## Owner decision required (choose one)
A. Add a Manager Email field to New Branch, which then creates the branch and sends the existing store-manager invitation (name, Staff ID and email) in one workflow. Requires a small orchestration change only (branch RPC followed by the existing invite-user call); no change to authentication.
B. Keep two steps (create branch, then invite the manager from Invitations), and show Manager Name / Staff ID fields on New Branch only as the first fields of that invitation step.
Until you choose, the specification item "Manager Name / Manager Staff ID on New Branch" is BLOCKED.
