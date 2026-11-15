# Walkthru context

Walkthru is the first app in the Kal Voe suite. A salesperson walks a site with
the customer and captures everything; Plot turns it into a design; Survey
documents the install. These are the words people see on screen. Code, tables
and stored values still use the old names until the suite rename tickets run
(after the database backup, KAL-577), so the "Code name" column says where to
look.

## Words

| Say | Avoid | Meaning | Code name |
| --- | --- | --- | --- |
| Node | Pin | Anything dropped on the plan. With a Category it gets a Tag and travels to Plot and Survey. | `nodes`, `pin-layer/*`, `Pin` |
| Default node | Untyped pin | A node with no Category. It stays in Walkthru. | `node_type_id = null` |
| Category | Node type | A kind of thing on the job (Camera, Door, Speaker). Comes from a Template. | `node_types`, `nodeType*` |
| Category Type | Subtype | An optional kind under a Category (PTZ, Fisheye). Not built yet. | none |
| Tag | Node title, Pin title | The device's name, such as C-1-01. | `nodes.title` |
| Template | Kit | A reusable set of Categories (Security, Cameras, Paging). | `templates` |
| Annotation | Markup | Lines, clouds, text, shapes and pen that aren't a device. | `annotations`, `markups/*` |
| Plan | Floor | One uploaded drawing file. It can hold several pages. | `floors`, `floor_assets` |
| Page | Sheet | One page of a plan. | `pageIndex` |
| Floor | Floor level | Which building floor a page shows. Set on the page with Building and Wing, behind the `suite` flag. | `page_locations.floor_label`, `nodes.floor_label` |
| Building, Wing, Location | Zone | Where a device sits. Building and Wing are set per page and copied onto its nodes; Location is set per node. Behind the `suite` flag. | `page_locations`, `nodes.building`, `nodes.wing`, `nodes.location` |
| Shared id | | The id one device keeps across Walkthru, Plot and Survey. Set the first time a node has a Category; never changes; copies keep it. | `nodes.suite_device_id` |
| Media | Attachments | Photo, Video, Audio recording, Transcript and Note. | `media_assets`, `audio_recordings`, `notes` |
| Company | Org, Team | The account a team shares; one sign-in across the suite. | `organizations` |

## Notes

- "Pin" as a verb for keeping a tool in the dock ("Pin current tool") is not the
  old node word and stays.
- "Floor plan" is the everyday name for the drawing and stays.
- Survey's Counter Pin is a separate Survey tool, not a node.
