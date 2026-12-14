-- Apply only after the standalone site is live.
revoke execute on function public.mesa_budget_api(uuid,text,date,jsonb) from service_role;
revoke execute on function mesa_private.mesa_budget(uuid,text,date,jsonb) from service_role;
