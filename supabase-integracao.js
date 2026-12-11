
(async function () {
  const SUPABASE_URL = "https://kfhqqdifpiothfrgfcja.supabase.co";
  const SUPABASE_KEY = "sb_publishable_lzvcRorQ6DvCHa5NtalhJQ_CStsQABJ";
  const SITE_URL = "https://luccoelhocwb.github.io/-meu-controle-financeiro/";

  const $ = (id) => document.getElementById(id);

  function loadSupabase() {
    return new Promise((resolve, reject) => {
      if (window.supabase?.createClient) return resolve();

      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
      script.onload = resolve;
      script.onerror = () => reject(new Error("Não foi possível carregar o Supabase."));
      document.head.appendChild(script);
    });
  }

  try {
    await loadSupabase();
  } catch (error) {
    alert(error.message);
    return;
  }

  const client = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    }
  );

  const app = document.querySelector(".app");

  if (!app) {
    alert("Não foi possível encontrar o painel financeiro.");
    return;
  }

  app.style.display = "none";

  const box = document.createElement("div");
  box.id = "financeAuth";
  box.style.cssText = `
    max-width:400px;
    margin:60px auto;
    padding:25px;
    background:white;
    color:#18243b;
    border-radius:15px;
    font-family:Arial,sans-serif;
    box-shadow:0 5px 25px #0002;
  `;

  box.innerHTML = `
    <h2>Financeiro Pro</h2>
    <p>Entre ou crie sua conta para acessar seus dados.</p>

    <input id="authEmail" type="email"
      placeholder="Seu e-mail"
      autocomplete="email"
      style="width:100%;padding:12px;margin:8px 0;box-sizing:border-box">

    <input id="authPass" type="password"
      placeholder="Sua senha"
      autocomplete="current-password"
      style="width:100%;padding:12px;margin:8px 0;box-sizing:border-box">

    <button id="authLogin"
      style="width:100%;padding:13px;background:#4169e1;color:white;border:0;border-radius:8px;margin-top:8px">
      Entrar
    </button>

    <button id="authRegister"
      style="width:100%;padding:13px;background:#15966b;color:white;border:0;border-radius:8px;margin-top:8px">
      Criar conta
    </button>

    <p id="authMessage" style="font-size:13px;overflow-wrap:anywhere"></p>
  `;

  document.body.prepend(box);

  function message(text) {
    $("authMessage").textContent = text;
  }

  function setLoading(loading) {
    $("authLogin").disabled = loading;
    $("authRegister").disabled = loading;
  }

  async function login(create) {
    const email = $("authEmail").value.trim();
    const password = $("authPass").value;

    if (!email || password.length < 6) {
      message("Informe um e-mail válido e uma senha com pelo menos 6 caracteres.");
      return;
    }

    setLoading(true);
    message("Aguarde...");

    try {
      let result;

      if (create) {
        result = await client.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: SITE_URL
          }
        });
      } else {
        result = await client.auth.signInWithPassword({
          email,
          password
        });
      }

      if (result.error) throw result.error;

      if (create && !result.data.session) {
        message("Conta criada! Abra o e-mail de confirmação. Se o link antigo expirou, solicite um novo cadastro ou reenvio de confirmação.");
        return;
      }

      if (result.data.user) {
        await start(result.data.user);
      }
    } catch (error) {
      message("Erro: " + error.message);
    } finally {
      setLoading(false);
    }
  }

  $("authLogin").addEventListener("click", () => login(false));
  $("authRegister").addEventListener("click", () => login(true));

  const uid = () => crypto.randomUUID();

  function validId(id) {
    return typeof id === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  }

  let currentUser = null;
  let syncing = false;
  let cloudReady = false;

  function getLocalData() {
    try {
      const data = JSON.parse(
        localStorage.getItem("financeProDashboard") || "null"
      );

      if (!data) return null;

      return {
        transactions: Array.isArray(data.transactions) ? data.transactions : [],
        budgets: Array.isArray(data.budgets) ? data.budgets : [],
        goals: Array.isArray(data.goals) ? data.goals : []
      };
    } catch {
      return null;
    }
  }

  async function loadCloud(user) {
    const tables = ["transactions", "budgets", "goals"];

    const results = await Promise.all(
      tables.map(table =>
        client.from(table)
          .select("*")
          .eq("user_id", user.id)
      )
    );

    const failed = results.find(result => result.error);

    if (failed) throw failed.error;

    const [transactions, budgets, goals] = results.map(r => r.data);

    return {
      transactions: transactions.map(x => ({
        id: x.id,
        description: x.description,
        amount: Number(x.amount),
        kind: x.type,
        category: x.category || "",
        date: x.transaction_date,
        payment: x.payment_method || "",
        status: x.status || "paid",
        notes: x.notes || ""
      })),

      budgets: budgets.map(x => ({
        id: x.id,
        category: x.category || x.name,
        limit: Number(x.amount)
      })),

      goals: goals.map(x => ({
        id: x.id,
        name: x.name,
        target: Number(x.target_amount),
        saved: Number(x.current_amount)
      }))
    };
  }

  function hasData(data) {
    return data && (
      data.transactions.length ||
      data.budgets.length ||
      data.goals.length
    );
  }

  function prepareRows(table, items, userId) {
    return items.map(item => {
      if (!validId(item.id)) item.id = uid();

      if (table === "transactions") {
        return {
          id: item.id,
          user_id: userId,
          description: item.description,
          amount: Number(item.amount),
          type: item.kind,
          category: item.category || "",
          transaction_date: item.date,
          payment_method: item.payment || "",
          status: item.status || "paid",
          notes: item.notes || ""
        };
      }

      if (table === "budgets") {
        return {
          id: item.id,
          user_id: userId,
          name: item.category || "Orçamento",
          category: item.category || "",
          amount: Number(item.limit)
        };
      }

      return {
        id: item.id,
        user_id: userId,
        name: item.name,
        target_amount: Number(item.target),
        current_amount: Number(item.saved || 0)
      };
    });
  }

  async function syncCloud() {
    if (!cloudReady || syncing || !currentUser) return;

    syncing = true;

    try {
      const tables = ["transactions", "budgets", "goals"];

      for (const table of tables) {
        const data = prepareRows(
          table,
          db[table],
          currentUser.id
        );

        if (data.length) {
          const result = await client
            .from(table)
            .upsert(data, { onConflict: "id" });

          if (result.error) throw result.error;
        }

        const ids = data.map(item => item.id);

        let query = client
          .from(table)
          .delete()
          .eq("user_id", currentUser.id);

        if (ids.length) {
          query = query.not("id", "in", "(" + ids.join(",") + ")");
        }

        const deletion = await query;

        if (deletion.error) throw deletion.error;
      }
    } catch (error) {
      console.error("Erro na sincronização:", error);
      message("Erro ao sincronizar: " + error.message);
    } finally {
      syncing = false;
    }
  }

  async function start(user) {
    message("Carregando seus dados...");

    try {
      currentUser = user;

      const cloud = await loadCloud(user);
      const local = getLocalData();

      if (
        !hasData(cloud) &&
        hasData(local) &&
        confirm("Encontramos dados salvos neste aparelho. Deseja importar para sua conta?")
      ) {
        db = local;
      } else {
        db = cloud;
      }

      localStorage.setItem(
        "financeProDashboard",
        JSON.stringify(db)
      );

      box.remove();
      app.style.display = "";

      cloudReady = true;

      const logout = document.createElement("button");
      logout.textContent = "Sair da conta";
      logout.style.cssText = `
        position:fixed;
        right:12px;
        bottom:12px;
        z-index:999;
        padding:10px;
        background:#e15c67;
        color:white;
        border:0;
        border-radius:8px;
      `;

      logout.onclick = async () => {
        cloudReady = false;
        await client.auth.signOut();
        location.reload();
      };

      document.body.appendChild(logout);

      window.save = function () {
        localStorage.setItem(
          "financeProDashboard",
          JSON.stringify(db)
        );

        render();
        syncCloud();
      };

      render();

      await syncCloud();

      message("");
    } catch (error) {
      cloudReady = false;
      currentUser = null;
      app.style.display = "none";
      box.style.display = "";
      message("Não foi possível carregar seus dados: " + error.message);
    }
  }

  try {
    const { data, error } = await client.auth.getSession();

    if (error) throw error;

    if (data.session) {
      await start(data.session.user);
    }
  } catch (error) {
    message("Erro ao verificar sua sessão: " + error.message);
  }
})();
