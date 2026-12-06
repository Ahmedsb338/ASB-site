export const pinStatus = async () => ({ ok: true, data: { has_pin: true, locked_until: null } });
export const pinSet = async () => ({ ok: true, data: { ok: true } }); export const pinChange = pinSet; export const pinReset = pinSet;
