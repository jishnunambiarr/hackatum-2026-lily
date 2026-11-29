// Admin reads and writes of user roles.
export async function listUsers(client) {
  const { data, error } = await client
    .from("profiles")
    .select("id,email,role")
    .order("email");
  if (error) throw error;
  return data;
}

export async function setRole(client, id, role) {
  const { error } = await client.rpc("set_user_role", {
    target: id,
    new_role: role,
  });
  if (error) throw new Error(error.message);
}
