-- Payroll target schema, PostgreSQL 16. DRAFT v2: NOT EXECUTED against a database.
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TABLE organization (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, legal_name text,
  address text, city text, state text, state_code char(2), pin_code text, country text NOT NULL DEFAULT 'IN',
  gstin text, logo_file_id uuid, settings jsonb NOT NULL DEFAULT '{}', version int NOT NULL DEFAULT 1);

CREATE TABLE user_account (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organization,
  role text NOT NULL CHECK (role IN ('SUPER_ADMIN','ADMIN','SUPERVISOR','EMPLOYEE','VIEWER')),
  full_name text NOT NULL, email citext, mobile text, password_hash text,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE','ARCHIVED')),
  joined_on date, exited_on date, employee_code text,
  bank_account_name_enc bytea, bank_account_no_enc bytea, bank_ifsc_enc bytea, bank_last4 text,
  id_number_enc bytea, id_last4 text, address text, version int NOT NULL DEFAULT 1,
  CHECK (email IS NOT NULL OR mobile IS NOT NULL));
CREATE UNIQUE INDEX ux_user_email ON user_account(org_id, email) WHERE status <> 'ARCHIVED';
CREATE UNIQUE INDEX ux_user_mobile ON user_account(org_id, mobile) WHERE status <> 'ARCHIVED';

CREATE TABLE user_scope (user_id uuid NOT NULL REFERENCES user_account, scope_type text NOT NULL CHECK (scope_type IN ('ORG','PROJECT','TEAM','SELF')),
  scope_id uuid, UNIQUE NULLS NOT DISTINCT (user_id, scope_type, scope_id));
CREATE TABLE device_session (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES user_account,
  device_id text NOT NULL, device_name text, shared_device boolean NOT NULL DEFAULT false, family_id uuid NOT NULL,
  refresh_hash text NOT NULL UNIQUE, previous_refresh_hash text, rotated_at timestamptz,
  expires_at timestamptz NOT NULL, revoked_at timestamptz, last_used_at timestamptz);
CREATE TABLE device_key (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES device_session,
  public_key bytea NOT NULL, algorithm text NOT NULL DEFAULT 'ES256', created_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz);
CREATE TABLE step_up_credential (user_id uuid PRIMARY KEY REFERENCES user_account, pin_hash text NOT NULL,
  failed_attempts int NOT NULL DEFAULT 0, locked_until timestamptz);
CREATE TABLE step_up_challenge (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES device_session,
  nonce bytea NOT NULL, action text NOT NULL, resource_hash text NOT NULL, expires_at timestamptz NOT NULL, used_at timestamptz);
CREATE TABLE step_up_grant (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES device_session,
  action text NOT NULL, resource_hash text NOT NULL, token_hash text NOT NULL UNIQUE, expires_at timestamptz NOT NULL, consumed_at timestamptz);
CREATE TABLE user_preference (user_id uuid PRIMARY KEY REFERENCES user_account, locale text NOT NULL DEFAULT 'en' CHECK (locale IN ('en','hi')), notification_prefs jsonb NOT NULL DEFAULT '{}');
CREATE TABLE password_reset_token (token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES user_account, expires_at timestamptz NOT NULL, used_at timestamptz);

CREATE TABLE file_object (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organization,
  kind text NOT NULL, entity_type text, entity_id uuid, storage_key text NOT NULL UNIQUE, file_name text NOT NULL,
  content_type text NOT NULL, size_bytes bigint NOT NULL CHECK (size_bytes >= 0), sha256 text,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','READY','DELETED')),
  uploaded_by uuid REFERENCES user_account, retention_until date);
ALTER TABLE organization ADD FOREIGN KEY (logo_file_id) REFERENCES file_object;

-- Work setup
CREATE TABLE client (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organization, name text NOT NULL,
  address_line text NOT NULL, city text NOT NULL, state text NOT NULL, state_code char(2) NOT NULL, pin_code text NOT NULL, country text NOT NULL DEFAULT 'IN',
  gstin text, contact_name text, contact_mobile text, status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ARCHIVED')),
  version int NOT NULL DEFAULT 1, UNIQUE (org_id, name));
CREATE TABLE project (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organization,
  kind text NOT NULL DEFAULT 'CLIENT' CHECK (kind IN ('CLIENT','INTERNAL')), client_id uuid REFERENCES client, name text NOT NULL,
  status text NOT NULL CHECK (status IN ('PLANNING','ACTIVE','ON_HOLD','COMPLETED','CANCELLED')),
  start_date date NOT NULL, end_date date, site_address text, site_city text, site_state text, site_state_code char(2), site_pin_code text,
  version int NOT NULL DEFAULT 1, CHECK ((kind = 'CLIENT') = (client_id IS NOT NULL)), CHECK (end_date IS NULL OR end_date >= start_date));
CREATE TABLE job_role (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organization,
  code text NOT NULL, name text NOT NULL, bill_rate_paise bigint NOT NULL CHECK (bill_rate_paise >= 0),
  cost_rate_paise bigint NOT NULL CHECK (cost_rate_paise >= 0), night_allowance_paise bigint NOT NULL DEFAULT 0 CHECK (night_allowance_paise >= 0),
  other_allowance_paise bigint NOT NULL DEFAULT 0 CHECK (other_allowance_paise >= 0), active boolean NOT NULL DEFAULT true,
  version int NOT NULL DEFAULT 1, UNIQUE (org_id, code));
CREATE TABLE placement (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organization,
  employee_id uuid NOT NULL REFERENCES user_account, project_id uuid NOT NULL REFERENCES project, job_role_id uuid NOT NULL REFERENCES job_role,
  supervisor_id uuid REFERENCES user_account, start_date date NOT NULL, end_date date, end_reason text,
  cost_rate_paise bigint CHECK (cost_rate_paise >= 0), bill_rate_paise bigint CHECK (bill_rate_paise >= 0),
  night_allowance_paise bigint CHECK (night_allowance_paise >= 0), other_allowance_paise bigint CHECK (other_allowance_paise >= 0),
  default_night_shift boolean NOT NULL DEFAULT false, weekly_off_days smallint[] NOT NULL DEFAULT '{}',
  voided_at timestamptz, version int NOT NULL DEFAULT 1,
  CHECK (end_date IS NULL OR end_date >= start_date),
  -- Covers ENDED placements too. Only a placement voided as a data-entry error is excluded.
  EXCLUDE USING gist (employee_id WITH =, daterange(start_date, end_date, '[]') WITH &&) WHERE (voided_at IS NULL));
CREATE TABLE holiday (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organization,
  project_id uuid REFERENCES project, holiday_date date NOT NULL, name text NOT NULL, paid boolean NOT NULL DEFAULT false,
  billable boolean NOT NULL DEFAULT false, UNIQUE NULLS NOT DISTINCT (org_id, project_id, holiday_date));

-- Requests (created before tables that point at them)
CREATE TABLE request (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organization,
  type text NOT NULL CHECK (type IN ('LEAVE','EXPENSE','TIMESHEET','PAY_QUERY','ASK_PAYROLL_ADMIN','PROFILE_CHANGE')),
  requester_id uuid NOT NULL REFERENCES user_account, subject_employee_id uuid NOT NULL REFERENCES user_account,
  assigned_to_id uuid REFERENCES user_account,
  status text NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING','APPROVED','RETURNED','REJECTED','ANSWERED','CANCELLED')),
  summary text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), version int NOT NULL DEFAULT 1);
CREATE INDEX ix_request_inbox ON request(org_id, status, assigned_to_id, created_at);
CREATE TABLE request_event (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL REFERENCES request,
  actor_id uuid NOT NULL REFERENCES user_account, event_type text NOT NULL, payload jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE request_message (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL REFERENCES request,
  author_id uuid NOT NULL REFERENCES user_account, body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());

-- Time
CREATE TABLE attendance_day (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organization,
  employee_id uuid NOT NULL REFERENCES user_account, placement_id uuid NOT NULL REFERENCES placement, work_date date NOT NULL,
  shift_no smallint NOT NULL DEFAULT 1, is_night_shift boolean NOT NULL DEFAULT false,
  status text NOT NULL CHECK (status IN ('PRESENT','HALF_DAY','WFH','LEAVE','ABSENT','HOLIDAY','WEEKLY_OFF')),
  leave_type_id uuid, overtime_minutes int NOT NULL DEFAULT 0 CHECK (overtime_minutes >= 0),
  cost_rate_paise bigint NOT NULL, bill_rate_paise bigint NOT NULL, night_allowance_paise bigint NOT NULL, other_allowance_paise bigint NOT NULL,
  billable_allowance_keys text[] NOT NULL DEFAULT '{}', marked_by_id uuid NOT NULL REFERENCES user_account,
  mark_source text NOT NULL CHECK (mark_source IN ('WEB','ANDROID_ONLINE','ANDROID_OFFLINE','APPROVAL')),
  notes text, version int NOT NULL DEFAULT 1, UNIQUE (employee_id, work_date, shift_no),
  CHECK (is_night_shift OR night_allowance_paise = 0));
CREATE INDEX ix_att_placement ON attendance_day(org_id, placement_id, work_date);
CREATE INDEX ix_att_date ON attendance_day(org_id, work_date);
CREATE TABLE attendance_change (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), attendance_day_id uuid NOT NULL REFERENCES attendance_day,
  actor_id uuid NOT NULL REFERENCES user_account, reason text NOT NULL, old_values jsonb NOT NULL, new_values jsonb NOT NULL,
  source_request_id uuid REFERENCES request, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE timesheet_week (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employee_id uuid NOT NULL REFERENCES user_account,
  week_start date NOT NULL CHECK (EXTRACT(ISODOW FROM week_start) = 1), status text NOT NULL CHECK (status IN ('DRAFT','SUBMITTED','APPROVED','RETURNED')),
  request_id uuid REFERENCES request, version int NOT NULL DEFAULT 1, UNIQUE (employee_id, week_start));
CREATE TABLE timesheet_day (timesheet_week_id uuid NOT NULL REFERENCES timesheet_week, work_date date NOT NULL,
  placement_id uuid REFERENCES placement, status text NOT NULL, note text, PRIMARY KEY (timesheet_week_id, work_date));

-- Leave, expenses, profile
CREATE TABLE leave_type (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organization, code text NOT NULL, name text NOT NULL,
  paid boolean NOT NULL DEFAULT false, billable boolean NOT NULL DEFAULT false, annual_days numeric(6,2) NOT NULL DEFAULT 0,
  accrual_rule jsonb, carry_forward_rule jsonb, active boolean NOT NULL DEFAULT true, UNIQUE (org_id, code));
ALTER TABLE attendance_day ADD FOREIGN KEY (leave_type_id) REFERENCES leave_type;
CREATE TABLE leave_ledger_entry (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employee_id uuid NOT NULL REFERENCES user_account,
  leave_type_id uuid NOT NULL REFERENCES leave_type, entry_type text NOT NULL CHECK (entry_type IN ('OPENING','ACCRUAL','USAGE','ADJUSTMENT','CANCELLATION')),
  days_delta numeric(6,2) NOT NULL, effective_date date NOT NULL, request_id uuid REFERENCES request, created_by uuid NOT NULL REFERENCES user_account, note text);
CREATE TABLE leave_request_detail (request_id uuid PRIMARY KEY REFERENCES request, leave_type_id uuid NOT NULL REFERENCES leave_type,
  from_date date NOT NULL, to_date date NOT NULL, requested_days numeric(6,2) NOT NULL, reason text, CHECK (to_date >= from_date));
CREATE TABLE expense_claim (request_id uuid PRIMARY KEY REFERENCES request, employee_id uuid NOT NULL REFERENCES user_account,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0), approved_amount_paise bigint CHECK (approved_amount_paise >= 0),
  expense_date date NOT NULL, category text NOT NULL, description text, receipt_file_id uuid NOT NULL REFERENCES file_object,
  payout_channel text NOT NULL DEFAULT 'PAYROLL' CHECK (payout_channel IN ('PAYROLL','BANK')));
CREATE TABLE expense_recovery (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employee_id uuid NOT NULL REFERENCES user_account,
  placement_id uuid REFERENCES placement, category text NOT NULL, amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  effective_date date NOT NULL, reason text NOT NULL, status text NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('APPROVED','RECOVERED','WAIVED')),
  approved_by uuid NOT NULL REFERENCES user_account);
CREATE TABLE profile_change_detail (request_id uuid PRIMARY KEY REFERENCES request, requested_changes_enc bytea NOT NULL,
  applied_at timestamptz, applied_by uuid REFERENCES user_account);

-- Payroll
CREATE TABLE policy_config (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organization,
  project_id uuid REFERENCES project, version_no int NOT NULL, effective_from date NOT NULL, rules jsonb NOT NULL,
  created_by uuid NOT NULL REFERENCES user_account, UNIQUE NULLS NOT DISTINCT (org_id, project_id, version_no));
CREATE TABLE pay_run (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organization,
  period_start date NOT NULL, period_end date NOT NULL, status text NOT NULL CHECK (status IN ('DRAFT','LOCKED','PAID','VOID')),
  policy_snapshot jsonb NOT NULL, locked_at timestamptz, locked_by uuid REFERENCES user_account, version int NOT NULL DEFAULT 1,
  CHECK (period_end >= period_start),
  EXCLUDE USING gist (org_id WITH =, daterange(period_start, period_end, '[]') WITH &&) WHERE (status <> 'VOID'));
CREATE TABLE pay_line (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), pay_run_id uuid NOT NULL REFERENCES pay_run,
  employee_id uuid NOT NULL REFERENCES user_account, gross_paise bigint NOT NULL, net_paise bigint NOT NULL CHECK (net_paise >= 0),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PAID','VOID')), paid_at timestamptz, paid_by uuid REFERENCES user_account,
  payment_reference text, bank_last4 text, payslip_snapshot jsonb, payslip_file_id uuid REFERENCES file_object,
  version int NOT NULL DEFAULT 1, UNIQUE (pay_run_id, employee_id));
CREATE TABLE pay_adjustment (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employee_id uuid NOT NULL REFERENCES user_account,
  source_change_id uuid UNIQUE REFERENCES attendance_change, amount_paise bigint NOT NULL, reason text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPLIED','CANCELLED')), created_by uuid NOT NULL REFERENCES user_account);
CREATE TABLE settlement (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employee_id uuid NOT NULL REFERENCES user_account,
  last_working_date date NOT NULL, status text NOT NULL CHECK (status IN ('PENDING','FINALISED','PAID','CANCELLED')),
  snapshot jsonb, net_paise bigint NOT NULL DEFAULT 0, payment_reference text, paid_at timestamptz,
  file_id uuid REFERENCES file_object, version int NOT NULL DEFAULT 1);
CREATE UNIQUE INDEX ux_settlement_live ON settlement(employee_id, last_working_date) WHERE status <> 'CANCELLED';
CREATE TABLE pay_line_item (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), pay_line_id uuid REFERENCES pay_line, settlement_id uuid REFERENCES settlement,
  kind text NOT NULL CHECK (kind IN ('BASE_PAY','NIGHT_ALLOWANCE','OTHER_ALLOWANCE','OVERTIME','ADVANCE_RECOVERY','EXPENSE_RECOVERY','REIMBURSEMENT','ADJUSTMENT','STATUTORY_DEDUCTION')),
  attendance_day_id uuid REFERENCES attendance_day, expense_request_id uuid REFERENCES expense_claim, recovery_id uuid REFERENCES expense_recovery,
  adjustment_id uuid REFERENCES pay_adjustment, amount_paise bigint NOT NULL, description text NOT NULL, voided_at timestamptz,
  CHECK (num_nonnulls(pay_line_id, settlement_id) = 1));
-- A day, claim, recovery or adjustment can be consumed once, whether by a pay run or a settlement.
CREATE UNIQUE INDEX ux_item_day ON pay_line_item(attendance_day_id, kind) WHERE voided_at IS NULL AND attendance_day_id IS NOT NULL;
CREATE UNIQUE INDEX ux_item_claim ON pay_line_item(expense_request_id) WHERE voided_at IS NULL AND expense_request_id IS NOT NULL;
CREATE UNIQUE INDEX ux_item_adj ON pay_line_item(adjustment_id) WHERE voided_at IS NULL AND adjustment_id IS NOT NULL;
-- Recoveries are not unique: the cap may collect one item over several runs. Service checks the remaining amount under a row lock.
CREATE TABLE advance (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organization,
  employee_id uuid NOT NULL REFERENCES user_account, client_id uuid REFERENCES client, project_id uuid REFERENCES project,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0), given_on date NOT NULL, note text, created_by uuid NOT NULL REFERENCES user_account);
CREATE TABLE advance_ledger_entry (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), advance_id uuid REFERENCES advance,
  employee_id uuid NOT NULL REFERENCES user_account, entry_type text NOT NULL CHECK (entry_type IN ('GIVEN','RECOVERY','ADJUSTMENT','WAIVER','REVERSAL')),
  delta_paise bigint NOT NULL CHECK (delta_paise <> 0), pay_line_id uuid REFERENCES pay_line, settlement_id uuid REFERENCES settlement,
  note text, created_by uuid NOT NULL REFERENCES user_account, created_at timestamptz NOT NULL DEFAULT now());

-- Billing
CREATE TABLE number_series (org_id uuid NOT NULL REFERENCES organization, doc_type text NOT NULL CHECK (doc_type IN ('INVOICE','CREDIT_NOTE')),
  fiscal_year text NOT NULL, next_no int NOT NULL DEFAULT 1, PRIMARY KEY (org_id, doc_type, fiscal_year));
CREATE TABLE invoice (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organization,
  client_id uuid NOT NULL REFERENCES client, project_id uuid NOT NULL REFERENCES project,
  kind text NOT NULL DEFAULT 'REGULAR' CHECK (kind IN ('REGULAR','SUPPLEMENTARY')),
  period_start date NOT NULL CHECK (EXTRACT(DAY FROM period_start) = 1), period_end date NOT NULL,
  invoice_number text NOT NULL, status text NOT NULL CHECK (status IN ('GENERATED','PARTIALLY_PAID','PAID','VOID')),
  supplier_snapshot jsonb NOT NULL, customer_snapshot jsonb NOT NULL, place_of_supply char(2) NOT NULL, sac_code text NOT NULL,
  subtotal_paise bigint NOT NULL, cgst_paise bigint NOT NULL DEFAULT 0, sgst_paise bigint NOT NULL DEFAULT 0, igst_paise bigint NOT NULL DEFAULT 0,
  total_paise bigint NOT NULL, issued_on date NOT NULL, due_date date NOT NULL, policy_snapshot jsonb NOT NULL,
  void_reason text, file_id uuid REFERENCES file_object, version int NOT NULL DEFAULT 1,
  CHECK (period_end = (period_start + INTERVAL '1 month' - INTERVAL '1 day')::date),
  CHECK (total_paise = subtotal_paise + cgst_paise + sgst_paise + igst_paise),
  UNIQUE (org_id, invoice_number));
CREATE UNIQUE INDEX ux_invoice_regular ON invoice(org_id, project_id, period_start) WHERE status <> 'VOID' AND kind = 'REGULAR';
CREATE TABLE invoice_line (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), invoice_id uuid NOT NULL REFERENCES invoice,
  kind text NOT NULL DEFAULT 'ATTENDANCE' CHECK (kind IN ('ATTENDANCE','ADJUSTMENT')),
  attendance_day_id uuid NOT NULL REFERENCES attendance_day, adjusts_line_id uuid REFERENCES invoice_line,
  source_change_id uuid REFERENCES attendance_change, day_fraction numeric(3,2) NOT NULL, bill_rate_paise bigint NOT NULL,
  allowance_paise bigint NOT NULL DEFAULT 0, line_total_paise bigint NOT NULL CHECK (line_total_paise >= 0), voided_at timestamptz,
  CHECK (kind = 'ATTENDANCE' OR (adjusts_line_id IS NOT NULL AND source_change_id IS NOT NULL)));
CREATE UNIQUE INDEX ux_invline_day ON invoice_line(attendance_day_id) WHERE voided_at IS NULL AND kind = 'ATTENDANCE';
CREATE UNIQUE INDEX ux_invline_change ON invoice_line(source_change_id) WHERE voided_at IS NULL AND kind = 'ADJUSTMENT';
CREATE TABLE invoice_payment (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), invoice_id uuid NOT NULL REFERENCES invoice,
  entry_type text NOT NULL CHECK (entry_type IN ('PAYMENT','REVERSAL')), amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  received_on date NOT NULL, method text NOT NULL CHECK (method IN ('BANK_TRANSFER','UPI','CHEQUE','CASH','OTHER')),
  reference text, reversal_of uuid UNIQUE REFERENCES invoice_payment, note text, recorded_by uuid NOT NULL REFERENCES user_account,
  CHECK ((entry_type = 'REVERSAL') = (reversal_of IS NOT NULL)));
-- Live references only. The row is deleted on reversal, so a corrected entry can reuse the bank reference.
CREATE TABLE payment_reference_claim (org_id uuid NOT NULL REFERENCES organization, client_id uuid NOT NULL REFERENCES client,
  reference_norm text NOT NULL, payment_id uuid NOT NULL UNIQUE REFERENCES invoice_payment, PRIMARY KEY (org_id, client_id, reference_norm));
CREATE TABLE credit_note (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organization,
  invoice_id uuid NOT NULL REFERENCES invoice, number text NOT NULL, issued_on date NOT NULL, reason text NOT NULL,
  taxable_paise bigint NOT NULL, cgst_paise bigint NOT NULL DEFAULT 0, sgst_paise bigint NOT NULL DEFAULT 0, igst_paise bigint NOT NULL DEFAULT 0,
  total_paise bigint NOT NULL CHECK (total_paise > 0), file_id uuid REFERENCES file_object, UNIQUE (org_id, number));
CREATE TABLE credit_note_line (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), credit_note_id uuid NOT NULL REFERENCES credit_note,
  invoice_line_id uuid NOT NULL REFERENCES invoice_line, source_change_id uuid REFERENCES attendance_change,
  taxable_paise bigint NOT NULL CHECK (taxable_paise > 0), UNIQUE NULLS NOT DISTINCT (invoice_line_id, source_change_id));

-- Platform
CREATE TABLE idempotency_key (org_id uuid NOT NULL, actor_id uuid NOT NULL, key uuid NOT NULL, action text NOT NULL, request_hash text NOT NULL,
  response_status int, response_body jsonb, expires_at timestamptz NOT NULL, PRIMARY KEY (org_id, actor_id, key));
CREATE TABLE activity_event (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organization, actor_id uuid REFERENCES user_account,
  verb text NOT NULL, entity_type text NOT NULL, entity_id uuid NOT NULL, summary text NOT NULL, visibility jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE activity_comment (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), activity_id uuid NOT NULL REFERENCES activity_event, author_id uuid NOT NULL REFERENCES user_account, body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE notification (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES user_account, type text NOT NULL, deep_link text NOT NULL, read_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE push_token (token text PRIMARY KEY, session_id uuid NOT NULL REFERENCES device_session, invalid_at timestamptz);
CREATE TABLE outbox_event (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL, event_type text NOT NULL, aggregate_id uuid NOT NULL, payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PROCESSING','DONE','FAILED')), attempts int NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(), locked_at timestamptz, last_error text);
CREATE INDEX ix_outbox ON outbox_event(status, available_at) WHERE status IN ('PENDING','FAILED');
CREATE TABLE security_audit_log (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid, actor_id uuid, action text NOT NULL, entity_type text, entity_id uuid,
  result text NOT NULL CHECK (result IN ('ALLOW','DENY')), metadata jsonb, request_id text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE import_batch (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organization, file_id uuid NOT NULL REFERENCES file_object,
  status text NOT NULL CHECK (status IN ('UPLOADED','PREVIEWED','COMMITTED','FAILED')), created_by uuid NOT NULL REFERENCES user_account);
CREATE TABLE import_row (batch_id uuid NOT NULL REFERENCES import_batch, row_no int NOT NULL, data_enc bytea NOT NULL, errors jsonb, outcome text, PRIMARY KEY (batch_id, row_no));

-- Integrity triggers
CREATE FUNCTION check_attendance_placement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM placement p WHERE p.id = NEW.placement_id AND p.employee_id = NEW.employee_id AND p.org_id = NEW.org_id
    AND p.voided_at IS NULL AND daterange(p.start_date, p.end_date, '[]') @> NEW.work_date;
  IF NOT FOUND THEN RAISE EXCEPTION 'attendance outside placement' USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tg_att_placement BEFORE INSERT OR UPDATE OF placement_id, employee_id, work_date ON attendance_day
  FOR EACH ROW EXECUTE FUNCTION check_attendance_placement();
CREATE FUNCTION forbid_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME; END $$;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['attendance_change','advance_ledger_entry','leave_ledger_entry','request_event','request_message','invoice_payment','credit_note_line','activity_comment','security_audit_log'] LOOP
    EXECUTE format('CREATE TRIGGER tg_%s_ro BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION forbid_mutation()', t, t);
  END LOOP;
END $$;
CREATE FUNCTION check_placement_keeps_attendance() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM attendance_day a WHERE a.placement_id = NEW.id AND (a.employee_id <> NEW.employee_id
      OR NEW.voided_at IS NOT NULL OR NOT daterange(NEW.start_date, NEW.end_date, '[]') @> a.work_date)) THEN
    RAISE EXCEPTION 'placement change would orphan attendance' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tg_placement_keeps_attendance BEFORE UPDATE OF employee_id, start_date, end_date, voided_at ON placement
  FOR EACH ROW EXECUTE FUNCTION check_placement_keeps_attendance();

-- ---- Hardening: issued money records are immutable ----
CREATE FUNCTION only_columns_may_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION '% rows cannot be deleted', TG_TABLE_NAME; END IF;
  IF (to_jsonb(NEW) - TG_ARGV) IS DISTINCT FROM (to_jsonb(OLD) - TG_ARGV) THEN
    RAISE EXCEPTION 'immutable column changed on %', TG_TABLE_NAME; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tg_invoice_frozen BEFORE UPDATE OR DELETE ON invoice FOR EACH ROW
  EXECUTE FUNCTION only_columns_may_change('status','void_reason','file_id','version');
CREATE TRIGGER tg_invoice_line_frozen BEFORE UPDATE OR DELETE ON invoice_line FOR EACH ROW
  EXECUTE FUNCTION only_columns_may_change('voided_at');
CREATE TRIGGER tg_credit_note_frozen BEFORE UPDATE OR DELETE ON credit_note FOR EACH ROW
  EXECUTE FUNCTION only_columns_may_change('file_id');

CREATE FUNCTION check_invoice_sum() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE inv uuid; bad boolean;
BEGIN
  IF TG_TABLE_NAME = 'invoice' THEN inv := NEW.id; ELSE inv := NEW.invoice_id; END IF;
  SELECT i.subtotal_paise <> COALESCE((SELECT sum(l.line_total_paise) FROM invoice_line l WHERE l.invoice_id = i.id AND l.voided_at IS NULL),0)
    INTO bad FROM invoice i WHERE i.id = inv AND i.status <> 'VOID';
  IF bad THEN RAISE EXCEPTION 'invoice subtotal does not equal its lines' USING ERRCODE = 'check_violation'; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER tg_invoice_sum AFTER INSERT ON invoice DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_invoice_sum();
CREATE CONSTRAINT TRIGGER tg_invoice_line_sum AFTER INSERT OR UPDATE ON invoice_line DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_invoice_sum();

CREATE FUNCTION guard_pay_run() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'DRAFT' THEN RAISE EXCEPTION 'only a draft run can be deleted'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.status <> 'DRAFT' AND (NEW.status = 'DRAFT' OR OLD.status = 'VOID'
      OR (NEW.period_start, NEW.period_end, NEW.policy_snapshot) IS DISTINCT FROM (OLD.period_start, OLD.period_end, OLD.policy_snapshot)) THEN
    RAISE EXCEPTION 'locked pay run cannot change'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tg_pay_run_guard BEFORE UPDATE OR DELETE ON pay_run FOR EACH ROW EXECUTE FUNCTION guard_pay_run();

CREATE FUNCTION guard_pay_line() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE run uuid; st text;
BEGIN
  IF TG_OP = 'DELETE' THEN run := OLD.pay_run_id; ELSE run := NEW.pay_run_id; END IF;
  SELECT status INTO st FROM pay_run WHERE id = run;
  IF st <> 'DRAFT' THEN
    IF TG_OP <> 'UPDATE' THEN RAISE EXCEPTION 'locked pay lines cannot be added or deleted'; END IF;
    IF (to_jsonb(NEW) - ARRAY['status','paid_at','paid_by','payment_reference','bank_last4','payslip_file_id','version'])
       IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status','paid_at','paid_by','payment_reference','bank_last4','payslip_file_id','version']) THEN
      RAISE EXCEPTION 'locked pay amounts cannot change'; END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER tg_pay_line_guard BEFORE INSERT OR UPDATE OR DELETE ON pay_line FOR EACH ROW EXECUTE FUNCTION guard_pay_line();

CREATE FUNCTION guard_pay_item() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE line uuid; st text;
BEGIN
  IF TG_OP = 'DELETE' THEN line := OLD.pay_line_id; ELSE line := NEW.pay_line_id; END IF;
  IF line IS NOT NULL THEN
    SELECT r.status INTO st FROM pay_line l JOIN pay_run r ON r.id = l.pay_run_id WHERE l.id = line;
    IF st <> 'DRAFT' AND (TG_OP <> 'UPDATE' OR (to_jsonb(NEW) - 'voided_at') IS DISTINCT FROM (to_jsonb(OLD) - 'voided_at')) THEN
      RAISE EXCEPTION 'locked pay items cannot change'; END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER tg_pay_item_guard BEFORE INSERT OR UPDATE OR DELETE ON pay_line_item FOR EACH ROW EXECUTE FUNCTION guard_pay_item();

-- ---- Hardening: core links stay inside one organisation ----
ALTER TABLE user_account ADD UNIQUE (id, org_id);
ALTER TABLE client ADD UNIQUE (id, org_id);
ALTER TABLE project ADD UNIQUE (id, org_id);
ALTER TABLE job_role ADD UNIQUE (id, org_id);
ALTER TABLE project ADD FOREIGN KEY (client_id, org_id) REFERENCES client (id, org_id);
ALTER TABLE placement ADD FOREIGN KEY (employee_id, org_id) REFERENCES user_account (id, org_id);
ALTER TABLE placement ADD FOREIGN KEY (project_id, org_id) REFERENCES project (id, org_id);
ALTER TABLE placement ADD FOREIGN KEY (job_role_id, org_id) REFERENCES job_role (id, org_id);
ALTER TABLE attendance_day ADD FOREIGN KEY (employee_id, org_id) REFERENCES user_account (id, org_id);
ALTER TABLE invoice ADD FOREIGN KEY (client_id, org_id) REFERENCES client (id, org_id);
ALTER TABLE invoice ADD FOREIGN KEY (project_id, org_id) REFERENCES project (id, org_id);
ALTER TABLE advance ADD FOREIGN KEY (employee_id, org_id) REFERENCES user_account (id, org_id);
