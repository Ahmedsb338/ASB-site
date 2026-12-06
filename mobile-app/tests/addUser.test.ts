import { allowedKinds, buildInvitePayload, inviteDeliveryKey, inviteFailureKey, validateAddUser } from '../src/utils/addUser';

const validFields = { fullName: 'Al', email: 'a@b.co', phone: '', staffId: 'E-001' };

describe('Add User role scope', () => {
  it('keeps the existing role-specific kinds', () => {
    expect(allowedKinds('master')).toEqual(['area_manager', 'store_manager', 'employee']);
    expect(allowedKinds('area_manager')).toEqual(['store_manager', 'employee']);
    expect(allowedKinds('store_manager')).toEqual(['employee']);
    expect(allowedKinds('employee')).toEqual([]);
    expect(allowedKinds(null)).toEqual([]);
  });
});

describe('Add User validation', () => {
  it('accepts a valid employee and store manager', () => {
    expect(validateAddUser('employee', validFields, null, 'store-1')).toEqual({});
    expect(validateAddUser('store_manager', validFields, null, 'store-1')).toEqual({});
  });
  it('accepts a valid area manager without a store', () => {
    expect(validateAddUser('area_manager', validFields, 'area-1', null)).toEqual({});
  });
  it('requires the area for an area manager', () => {
    expect(validateAddUser('area_manager', validFields, null, 'store-1')).toEqual({ area: 'errSelectArea' });
  });
  it('requires a store and valid staff ID for store-bound users', () => {
    expect(validateAddUser('employee', { ...validFields, staffId: 'bad id' }, null, null)).toEqual({
      store: 'errSelectStore',
      staffId: 'errStaffId',
    });
  });
  it('preserves the existing field validation messages', () => {
    expect(validateAddUser('employee', { fullName: 'A', email: 'bad', phone: '12-34', staffId: 'E-001' }, null, 'store-1')).toEqual({
      fullName: 'errName',
      email: 'errEmail',
      phone: 'errPhone',
    });
  });
});

describe('Add User submission payload', () => {
  const fields = {
    fullName: ' Al ',
    displayName: ' Ali ',
    email: ' A@B.CO ',
    phone: ' +201000000000 ',
    staffId: ' E-001 ',
    managerCode: ' M-1 ',
  };
  it('builds the unchanged area manager payload', () => {
    expect(buildInvitePayload('area_manager', fields, 'area-1', 'store-1', 'en')).toEqual({
      full_name: 'Al',
      email: 'a@b.co',
      phone: '+201000000000',
      language: 'en',
      area_id: 'area-1',
      manager_code: 'M-1',
    });
  });
  it('builds the unchanged employee payload and omits area fields', () => {
    expect(buildInvitePayload('employee', { ...fields, phone: '', managerCode: 'M-1' }, null, 'store-1', 'ar')).toEqual({
      full_name: 'Al',
      email: 'a@b.co',
      phone: undefined,
      language: 'ar',
      store_id: 'store-1',
      staff_id: 'E-001',
      display_name: 'Ali',
    });
  });
  it('keeps the server error mapping', () => {
    expect(inviteFailureKey(403, 'forbidden')).toBe('errForbidden');
    expect(inviteFailureKey(409, 'duplicate')).toBe('errDuplicate');
    expect(inviteFailureKey(400, 'invalid')).toBe('errInvalidRequest');
    expect(inviteFailureKey(0, 'network_error')).toBe('errNetwork');
    expect(inviteFailureKey(500, 'server_error')).toBe('errGeneric');
  });
  it('keeps the email delivery messages', () => {
    expect(inviteDeliveryKey('sent')).toBe('invSent');
    expect(inviteDeliveryKey('not_configured')).toBe('invNotConfigured');
    expect(inviteDeliveryKey('failed')).toBe('invFailed');
  });
});
