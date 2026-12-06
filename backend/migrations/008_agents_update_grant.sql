-- Required by PUT /agents/:id. Requires role app_user (created out-of-band).
GRANT UPDATE ON agents TO app_user;

-- down: REVOKE UPDATE ON agents FROM app_user;
