# Permissions

One role per person, valid in every company they can access. Administrators access all companies.

## Stage 1

| Action | User | Technical | Administrator |
| --- | --- | --- | --- |
| See a company | If a member | If a member | All |
| See people | Those who share a company | Those who share a company | All |
| See the name of who requested or holds a ticket, or is in its Person column | On tickets they see | On tickets they see | All |
| See the names of Administrators | Only as above | Yes, to pick them in a Person column | All |
| See other people's email | No | Yes | Yes |
| Create, edit, archive or restore a company | No | No | Yes |
| Invite, resend or revoke | No | No | Yes |
| Change role or company access | No | No | Yes |
| Deactivate or reactivate a person | No | No | Yes |
| Change own password | Yes | Yes | Yes |
| Read audit and activity entries | No | No | Yes |

## Guard rails

- The last active Administrator cannot be deactivated or lose the role. Take `pg_advisory_xact_lock` before counting, so two simultaneous changes cannot remove the last two.
- Administrators cannot deactivate themselves or change their own role.
- Users and Technicals need at least one company, both when invited and when their access is edited. Archived companies are not offered, and editing leaves access to them unchanged.
- Changing a role, or deactivating someone, ends their sessions with `app.revoke_sessions()`.
- Removing company access takes effect on the next request.

## Responses

| Situation | Result |
| --- | --- |
| Not signed in | Redirect to sign-in, or 401 for API routes |
| Record in a company the person cannot access | 404, so its existence is not revealed |
| Action the role does not allow | 403 or code `FORBIDDEN` |

The last two are recorded as `access.denied`. See `05-audit-log.md`.

## Later stages

| Action | User | Technical | Administrator |
| --- | --- | --- | --- |
| Create a ticket | Yes | Yes | Yes |
| See tickets | Own | All in their companies | All |
| Comment and attach files | On own tickets | Yes | Yes |
| Edit ticket fields | No | Yes | Yes |
| Take an unassigned ticket | No | Yes | Yes |
| Assign or change the assignee | No | No | Yes |
| Manage folders, boards, groups, columns and statuses | No | No | Yes |
| Use the audit panel | No | No | Yes |
| Set a company's SLA | No | No | Yes |
| See SLA | No | Yes | Yes |
| Read and mark notifications | Own | Own | Own |
| Turn notification emails on or off | Own | Own | Own |
| Ask the help assistant, and mark its answers | Yes | Yes | Yes |
| Read the assistant's log of questions | No | No | Yes |
