
(async function () {
  try {
    // Check Supabase connection
    if (typeof supabaseClient === "undefined") {
      throw new Error("Supabase connection not found.");
    }

    // Check current login session
    const { data, error } =
      await supabaseClient.auth.getSession();

    if (error) throw error;

    if (!data.session) {
      window.location.replace("login.html");
      return;
    }

    // Verify owner profile
    const { data: profile, error: profileError } =
      await supabaseClient
        .from("profiles")
        .select("id")
        .eq("id", data.session.user.id)
        .maybeSingle();

    if (profileError || !profile) {
      await supabaseClient.auth.signOut();
      window.location.replace("login.html");
      return;
    }

    document.documentElement.classList.add("authenticated");

    window.dispatchEvent(
      new Event("rentbook:authenticated")
    );

  } catch (error) {
    console.error("Authentication error:", error);
    window.location.replace("login.html");
  }
})();
