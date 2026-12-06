import type { Lang } from '../localization';
import type { Role } from './roles';
import { isValidEmail, isValidFullName, isValidPhone, isValidStaffId } from './validation';

export type AddUserKind = 'area_manager' | 'store_manager' | 'employee';

export type AddUserFields = {
  fullName: string;
  displayName: string;
  email: string;
  phone: string;
  staffId: string;
  managerCode: string;
};

export type AddUserErrorKey = 'errName' | 'errEmail' | 'errPhone' | 'errStaffId' | 'errSelectArea' | 'errSelectStore';

export type AddUserErrors = Partial<Record<'fullName' | 'email' | 'phone' | 'staffId' | 'area' | 'store', AddUserErrorKey>>;

export type InvitePayload = {
  full_name: string;
  email: string;
  phone?: string;
  language: Lang;
  area_id?: string;
  manager_code?: string;
  store_id?: string;
  staff_id?: string;
  display_name?: string;
};

export type EmailDelivery = 'sent' | 'not_configured' | 'failed';

export type InviteFailureKey = 'errForbidden' | 'errDuplicate' | 'errInvalidRequest' | 'errNetwork' | 'errGeneric';

export type InviteDeliveryKey = 'invSent' | 'invNotConfigured' | 'invFailed';

const KINDS: Record<Role, AddUserKind[]> = {
  master: ['area_manager', 'store_manager', 'employee'],
  area_manager: ['store_manager', 'employee'],
  store_manager: ['employee'],
  employee: [],
};

export function allowedKinds(role: Role | null): AddUserKind[] {
  return role ? [...KINDS[role]] : [];
}

export function validateAddUser(
  kind: AddUserKind,
  fields: Pick<AddUserFields, 'fullName' | 'email' | 'phone' | 'staffId'>,
  areaId: string | null,
  storeId: string | null,
): AddUserErrors {
  const errors: AddUserErrors = {};
  if (!isValidFullName(fields.fullName)) errors.fullName = 'errName';
  if (!isValidEmail(fields.email)) errors.email = 'errEmail';
  if (!isValidPhone(fields.phone)) errors.phone = 'errPhone';
  if (kind === 'area_manager') {
    if (!areaId) errors.area = 'errSelectArea';
  } else {
    if (!storeId) errors.store = 'errSelectStore';
    if (!isValidStaffId(fields.staffId)) errors.staffId = 'errStaffId';
  }
  return errors;
}

export function buildInvitePayload(
  kind: AddUserKind,
  fields: AddUserFields,
  areaId: string | null,
  storeId: string | null,
  language: Lang,
): InvitePayload {
  const common = {
    full_name: fields.fullName.trim(),
    email: fields.email.trim().toLowerCase(),
    phone: fields.phone.trim() || undefined,
    language,
  };
  return kind === 'area_manager'
    ? { ...common, area_id: areaId!, manager_code: fields.managerCode.trim() || undefined }
    : { ...common, store_id: storeId!, staff_id: fields.staffId.trim(), display_name: fields.displayName.trim() || undefined };
}

export function inviteFailureKey(status: number, error: string): InviteFailureKey {
  if (status === 403) return 'errForbidden';
  if (status === 409) return 'errDuplicate';
  if (status === 400) return 'errInvalidRequest';
  if (error === 'network_error') return 'errNetwork';
  return 'errGeneric';
}

export function inviteDeliveryKey(delivery: EmailDelivery): InviteDeliveryKey {
  if (delivery === 'sent') return 'invSent';
  if (delivery === 'not_configured') return 'invNotConfigured';
  return 'invFailed';
}
