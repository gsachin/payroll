-- Run on an empty database after schema.sql:  psql -v ON_ERROR_STOP=1 -f schema.sql -f constraint_tests.sql
-- Every check must print PASS. Do not edit a test to make it pass.
CREATE FUNCTION must_fail(label text, q text, expect text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE q; SET CONSTRAINTS ALL IMMEDIATE; EXCEPTION WHEN OTHERS THEN
    IF position(expect in SQLERRM) > 0 THEN RAISE NOTICE 'PASS %', label; RETURN; END IF;
    RAISE EXCEPTION 'FAIL % (wrong error: %)', label, SQLERRM; END;
  RAISE EXCEPTION 'FAIL % (statement succeeded)', label;
END $$;
BEGIN;
INSERT INTO organization(id,name) VALUES ('00000000-0000-0000-0000-000000000001','O1'),('00000000-0000-0000-0000-000000000002','O2');
INSERT INTO user_account(id,org_id,role,full_name,email) VALUES
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','ADMIN','Admin','a@x.test'),
 ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001','EMPLOYEE','Emp','e@x.test');
INSERT INTO client(id,org_id,name,address_line,city,state,state_code,pin_code) VALUES ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','C','a','c','s','27','400001');
INSERT INTO project(id,org_id,client_id,name,status,start_date) VALUES ('30000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','P','ACTIVE','2026-01-01');
INSERT INTO job_role(id,org_id,code,name,bill_rate_paise,cost_rate_paise) VALUES ('40000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','G','Guard',120000,80000);
INSERT INTO placement(id,org_id,employee_id,project_id,job_role_id,start_date,end_date) VALUES ('50000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','2026-11-01','2026-11-30');
INSERT INTO attendance_day(id,org_id,employee_id,placement_id,work_date,status,cost_rate_paise,bill_rate_paise,night_allowance_paise,other_allowance_paise,marked_by_id,mark_source) VALUES
 ('60000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','50000000-0000-0000-0000-000000000001','2026-11-02','PRESENT',80000,120000,0,5000,'10000000-0000-0000-0000-000000000001','WEB');
SELECT must_fail('C01 overlapping placement', $q$INSERT INTO placement(org_id,employee_id,project_id,job_role_id,start_date) VALUES ('00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','2026-11-15')$q$, 'exclusion constraint');
SELECT must_fail('C02 duplicate day', $q$INSERT INTO attendance_day SELECT (jsonb_populate_record(a, jsonb_build_object('id', gen_random_uuid()))).* FROM attendance_day a$q$, 'duplicate key');
SELECT must_fail('C03 day outside placement', $q$UPDATE attendance_day SET work_date='2026-12-01'$q$, 'outside placement');
SELECT must_fail('C04 placement shrink strands day', $q$UPDATE placement SET end_date='2026-11-01'$q$, 'orphan attendance');
SELECT must_fail('C05 cross-org placement', $q$INSERT INTO placement(org_id,employee_id,project_id,job_role_id,start_date) VALUES ('00000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','2027-01-01')$q$, 'foreign key');
INSERT INTO pay_run(id,org_id,period_start,period_end,status,policy_snapshot) VALUES ('70000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','2026-11-01','2026-11-30','DRAFT','{}');
INSERT INTO pay_line(id,pay_run_id,employee_id,gross_paise,net_paise) VALUES ('71000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002',85000,85000);
INSERT INTO pay_line_item(pay_line_id,kind,attendance_day_id,amount_paise,description) VALUES ('71000000-0000-0000-0000-000000000001','BASE_PAY','60000000-0000-0000-0000-000000000001',80000,'base');
SELECT must_fail('C06 day paid twice', $q$INSERT INTO pay_line_item(pay_line_id,kind,attendance_day_id,amount_paise,description) VALUES ('71000000-0000-0000-0000-000000000001','BASE_PAY','60000000-0000-0000-0000-000000000001',80000,'again')$q$, 'duplicate key');
UPDATE pay_run SET status='LOCKED';
SELECT must_fail('C07 overlapping pay run', $q$INSERT INTO pay_run(org_id,period_start,period_end,status,policy_snapshot) VALUES ('00000000-0000-0000-0000-000000000001','2026-11-15','2026-12-15','DRAFT','{}')$q$, 'exclusion constraint');
SELECT must_fail('C08 locked amount edit', $q$UPDATE pay_line SET net_paise=1$q$, 'cannot change');
SELECT must_fail('C09 locked item delete', $q$DELETE FROM pay_line_item$q$, 'cannot change');
SELECT must_fail('C10 unlock run', $q$UPDATE pay_run SET status='DRAFT'$q$, 'cannot change');
INSERT INTO invoice(id,org_id,client_id,project_id,period_start,period_end,invoice_number,status,supplier_snapshot,customer_snapshot,place_of_supply,sac_code,subtotal_paise,total_paise,issued_on,due_date,policy_snapshot)
 VALUES ('80000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','2026-11-01','2026-11-30','INV-1','GENERATED','{}','{}','27','TEST',125000,125000,'2026-12-01','2026-12-31','{}');
INSERT INTO invoice_line(invoice_id,attendance_day_id,day_fraction,bill_rate_paise,allowance_paise,line_total_paise) VALUES ('80000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001',1,120000,5000,125000);
SET CONSTRAINTS ALL IMMEDIATE; SET CONSTRAINTS ALL DEFERRED;
SELECT must_fail('C11 issued total edit', $q$UPDATE invoice SET total_paise=1, subtotal_paise=1$q$, 'immutable column');
SELECT must_fail('C12 issued line edit', $q$UPDATE invoice_line SET line_total_paise=1$q$, 'immutable column');
SELECT must_fail('C13 second regular invoice', $q$INSERT INTO invoice SELECT (jsonb_populate_record(i, jsonb_build_object('id', gen_random_uuid(),'invoice_number','INV-2'))).* FROM invoice i$q$, 'duplicate key');
SELECT must_fail('C14 lines do not match subtotal', $q$INSERT INTO invoice(org_id,client_id,project_id,kind,period_start,period_end,invoice_number,status,supplier_snapshot,customer_snapshot,place_of_supply,sac_code,subtotal_paise,total_paise,issued_on,due_date,policy_snapshot) VALUES ('00000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','SUPPLEMENTARY','2026-11-01','2026-11-30','INV-3','GENERATED','{}','{}','27','TEST',999,999,'2026-12-01','2026-12-31','{}')$q$, 'does not equal its lines');
ROLLBACK;
