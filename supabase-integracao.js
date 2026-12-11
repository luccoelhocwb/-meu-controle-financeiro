(async function () {
  const SUPABASE_URL = "https://kfhqqdifpiothfrgfcja.supabase.co";
  const SUPABASE_KEY = "sb_publishable_lzvcRorQ6DvCHa5NtalhJQ_CStsQABJ";

  const loadScript = () => new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });

  await loadScript();

  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  document.querySelector(".app").style.display = "none";

  const box = document.createElement("div");
  box.style = "max-width:400px;margin:60px auto;padding:25px;background:white;border-radius:15px;font-family:Arial;box-shadow:0 5px 25px #0002";
  box.innerHTML = `
    <h2>Financeiro Pro</h2>
    <p>Entre ou crie sua conta para acessar seus dados.</p>
    <input id="authEmail" type="email" placeholder="Seu e-mail" style="width:100%;padding:12px;margin:8px 0;box-sizing:border-box">
    <input id="authPass" type="password" placeholder="Sua senha" style="width:100%;padding:12px;margin:8px 0;box-sizing:border-box">
    <button id="authLogin" style="width:100%;padding:13px;background:#4169e1;color:white;border:0;border-radius:8px;margin-top:8px">Entrar</button>
    <button id="authRegister" style="width:100%;padding:13px;background:#15966b;color:white;border:0;border-radius:8px;margin-top:8px">Criar conta</button>
    <p id="authMessage" style="font-size:13px"></p>
  `;
  document.body.prepend(box);

  const message = text => {
    document.getElementById("authMessage").textContent = text;
  };

  async function login(create) {
    const email = document.getElementById("authEmail").value.trim();
    const password = document.getElementById("authPass").value;

    if (!email || password.length < 6) {
      message("Informe o e-mail e uma senha com pelo menos 6 caracteres.");
      return;
    }

    message("Aguarde...");

    const result = create
      ? await client.auth.signUp({ email, password })
      : await client.auth.signInWithPassword({ email, password });

    if (result.error) {
      message(result.error.message);
      return;
    }

    if (create && !result.data.session) {
      message("Conta criada! Confirme seu e-mail para entrar.");
      return;
    }

    await start(result.data.user);
  }

  document.getElementById("authLogin").onclick = () => login(false);
  document.getElementById("authRegister").onclick = () => login(true);

  const uid = () => crypto.randomUUID();

  async function start(user) {
    message("Carregando seus dados...");

    const tables = ["transactions", "budgets", "goals"];
    const results = await Promise.all(
      tables.map(table =>
        client.from(table).select("*").eq("user_id", user.id)
      )
    );

    const error = results.find(r => r.error);
    if (error) {
      message("Erro ao carregar dados: " + error.error.message);
      return;
    }

    const cloud = results.map(r => r.data);
    const hasCloud = cloud.some(rows => rows.length > 0);
    const local = JSON.parse(localStorage.getItem("financeProDashboard") || "null");

    if (!hasCloud && local &&
        (local.transactions.length || local.budgets.length || local.goals.length)) {
      if (confirm("Encontramos dados salvos neste aparelho. Deseja importar para sua conta?")) {
        db = local;
      } else {
        db = { transactions: [], budgets: [], goals: [] };
      }
    } else {
      db = {
        transactions: cloud[0].map(x => ({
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
        budgets: cloud[1].map(x => ({
          id: x.id,
          category: x.category || x.name,
          limit: Number(x.amount)
        })),
        goals: cloud[2].map(x => ({
          id: x.id,
          name: x.name,
          target: Number(x.target_amount),
          saved: Number(x.current_amount)
        }))
      };
    }

    document.querySelector(".app").style.display = "";
    box.remove();

    const originalSave = window.save;

    window.save = function () {
      localStorage.setItem("financeProDashboard", JSON.stringify(db));
      render();
      sync();
    };

    async function sync() {
      for (const table of tables) {
        const rows = db[table];

        const data = rows.map(item => {
          if (!item.id || !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(item.id)) {
            item.id = uid();
          }

          if (table === "transactions") {
            return {
              id: item.id,
              user_id: user.id,
              description: item.description,
              amount: item.amount,
              type: item.kind,
              category: item.category,
              transaction_date: item.date,
              payment_method: item.payment,
              status: item.status,
              notes: item.notes || ""
            };
          }

          if (table === "budgets") {
            return {
              id: item.id,
              user_id: user.id,
              name: item.category,
              category: item.category,
              amount: item.limit
            };
          }

          return {
            id: item.id,
            user_id: user.id,
            name: item.name,
            target_amount: item.target,
            current_amount: item.saved
          };
        });

        if (data.length) {
          const result = await client.from(table).upsert(data);
          if (result.error) console.error(result.error);
        }

        const ids = data.map(x => x.id);
        let query = client.from(table).delete().eq("user_id", user.id);
        if (ids.length) query = query.not("id", "in", "(" + ids.join(",") + ")");
        const deletion = await query;
        if (deletion.error) console.error(deletion.error);
      }
    }

    const logout = document.createElement("button");
    logout.textContent = "Sair da conta";
    logout.style = "position:fixed;right:12px;bottom:12px;z-index:99;padding:10px;background:#e15c67;color:white;border:0;border-radius:8px";
    logout.onclick = async () => {
      await client.auth.signOut();
      location.reload();
    };
    document.body.appendChild(logout);

    window.save = function () {
      localStorage.setItem("financeProDashboard", JSON.stringify(db));
      render();
      sync();
    };

    render();
    await sync();
  }

  const { data } = await client.auth.getSession();
  if (data.session) {
    await start(data.session.user);
  }
})();
