"""Explicit Shard Cloud catalog and shared authorization classification.

Remote argument schemas are discovered per configured project, never guessed.
A catalog entry grants no permission to execute it.
"""
READ_TOOLS = {
    "get_alerts", "get_app", "get_app_deploys", "get_app_logs", "get_app_status",
    "get_backups", "get_custom_domain_info", "get_custom_image",
    "get_custom_image_build_logs", "get_database", "get_database_status",
    "get_http_logs", "get_load_balancer", "get_metrics", "get_vm",
    "get_vm_distros", "get_vm_timeseries", "get_vps_templates", "list_apps",
    "list_custom_images", "list_database_versions", "list_databases", "list_load_balancers",
    "list_vms", "list_files", "read_file", "search_files", "search_files_by_name",
    "get_database_connection_url", "get_deploy_token", "get_envs", "download_backup",
}
WRITE_TOOLS = {
    "add_custom_domain", "add_load_balancer_target", "change_database_password",
    "change_vm_password", "claim_load_balancer_domain", "clear_custom_domain_cache",
    "create_alert", "create_app", "create_app_from_custom_image", "create_backup",
    "create_custom_image", "create_database", "create_load_balancer", "create_vm",
    "delete_alert", "delete_app", "delete_backup", "delete_custom_image", "delete_database",
    "delete_deploy_token", "delete_file", "delete_load_balancer",
    "delete_load_balancer_error_page", "delete_vm", "exec_command", "exec_vm_command",
    "move_file", "reinstall_vm", "remove_custom_domain", "remove_load_balancer_domain",
    "remove_load_balancer_target", "restart_app", "restore_backup", "restore_deploy",
    "set_deploy_token", "set_envs", "set_load_balancer_domain_group",
    "set_load_balancer_error_page", "set_load_balancer_target_enabled",
    "set_load_balancer_target_group", "setup_load_balancer_domain_dns", "start_app",
    "start_database", "start_vm", "stop_app", "stop_database", "stop_vm",
    "update_app_analytics", "update_app_code", "update_app_resources",
    "update_auto_restart_on_deploy", "update_autobackup", "update_custom_image",
    "update_database_resources", "update_load_balancer_settings", "update_vm_resources",
    "write_file",
}
TOOLS = READ_TOOLS | WRITE_TOOLS
TERMINAL_TOOLS = {"exec_command", "exec_vm_command"}
# These results may contain credentials, signed URLs, or authenticated upload commands.
PRIVATE_RESULTS = {
    "get_envs", "get_deploy_token", "get_database_connection_url", "download_backup",
    "create_app", "create_custom_image", "update_app_code", "update_custom_image",
    "set_deploy_token", "change_database_password", "change_vm_password",
    "create_database", "create_vm", "reinstall_vm", "set_envs",
}
# Reading arbitrary content can expose secrets; require a local confirmation.
CONTENT_READS = {"get_app_logs", "get_custom_image_build_logs", "get_http_logs",
                 "read_file", "search_files", "search_files_by_name", "list_files"}
META_TOOLS = {"ops_infra_status", "ops_infra_test_mcp", "ops_infra_mcp_tools"}

def operation(tool):
    if tool in META_TOOLS or tool in READ_TOOLS:
        return "ops_infra_read"
    if tool in WRITE_TOOLS:
        return "ops_infra_write"
    raise ValueError("unknown_shard_tool")
