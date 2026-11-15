# Walkthru Context

Walkthru is the first app in the Kal Voe suite (Walkthru, Plot, Survey). Sales
walks a site, drops nodes on the plan, and talks, writes and takes photos as
they go. The suite spec is Linear KAL-584. These are the words Walkthru shows
on screen. Code and table names keep their old names (`nodes`, `node_types`,
`floors`, `pin-layer`, `markups`); only screen text follows this list.

## Words

| Use | Means | Avoid |
| --- | --- | --- |
| **Node** | A spot dropped on a page. Notes, photos, video and audio hang off it. | Pin (Survey has Counter Pins) |
| **Category** | What kind of node it is (Camera, Door). Defined per account, grouped in a Template. A node with no Category is a Default node. | Node type, Type |
| **Tag** | The node's name, the same name the device keeps in Plot and Survey (e.g. Camera 1). | Node title, Pin title, Title |
| **Annotation** | A drawn mark that is not a node: pen, highlighter, shapes, text, measure. | Markup |
| **Page** | One page of an uploaded plan, as shown in the rail. | Floor (for the page), Sheet |
| **Building** | Which building a page shows. One plan set can hold several. | |
| **Wing** | Which wing of the building a page shows. | |
| **Floor** | Which floor of the building a page shows. Set on the page with Building and Wing. | Floor level |
| **Location** | The room or area a node is in, set per node. | Zone, Area |
| **Favorites** | Tools kept in the favorites bar. | Pinned tools |

## Rules

- A page's Building, Wing and Floor are copied onto every node on it, and onto
  nodes placed there later. A node cannot set them itself.
- A node with a Category gets a shared id (`suite_device_id`) the first time it
  has one. The id never changes, and copies keep it. This is how one device is
  tracked from Walkthru into Plot and Survey.
- Building, Wing, Floor and Location show only behind the `suite` flag
  (Walkthru Nightly) until the hand-off ships.
