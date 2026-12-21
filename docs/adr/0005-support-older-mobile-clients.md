# Keep the API compatible with older mobile clients

Mobile users can keep an installed version after the server has been updated,
so a successful type check of the current workspace cannot guarantee compatibility.
Prefer additive changes and deprecate old behavior in stages. For example, when
renaming a response field, keep returning the old field while supported clients
still read it.
