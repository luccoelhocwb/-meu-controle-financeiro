
(async function () {
  "use strict";

  const SUPABASE_URL = "https://kfhqqdifpiothfrgfcja.supabase.co";
  const SUPABASE_KEY = "sb_publishable_lzvcRorQ6DvCHa5NtalhJQ_CStsQABJ";
  const SITE_URL = "https://luccoelhocwb.github.io/-meu-controle-financeiro/";
  const ADMIN_EMAIL = "luccoelhowb@gmail.com";

  const $ = id => document.getElementById(id);

  let client;
  let currentUser = null;
  let cloudReady = false;
  let syncing = false;
  let syncAgain = false;

  function loadLibrary() {
    return new Promise((resolve, reject) => {
      if (window.supabase?.createClient) return resolve();

      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
      script.onload = resolve;
      script.onerror = () =>
        reject(new Error("Falha ao carregar o Supabase."));
      document.head.appendChild(script);
    });
  }

  function showMessage(text) {
    const element = $("authMessage");
    if (element) element.textContent = text;
    else console.log("[Financeiro Pro]", text);
  }

  function showNotice(text) {
    let notice = $("cloudNotice");

    if (!notice) {
      notice = document.createElement("div");
      notice.id = "cloudNotice";
      notice.style.cssText =
        "position:fixed;bottom:12px;left:12px;right:12px;padding:12px;background:#fff4d6;color:#745719;border-radius:8px;z-index:9999;font:13px Arial";
      document.body.appendChild(notice);
    }

    notice.textContent = text;
  }

  function hideNotice() {
    $("cloudNotice")?.remove();
  }

  function getLocalData() {
    try {
      const value = JSON.parse(
        localStorage.getItem("financeProDashboard") || "null"
      );

      if (!value) return null;

      return {
        transactions: Array.isArray(value.transactions)
          ? value.transactions : [],
        budgets: Array.isArray(value.budgets)
          ? value.budgets : [],
        goals: Array.isArray(value.goals)
          ? value.goals : []
      };
    } catch {
      return null;
    }
  }

  function hasData(data) {
    return !!data && (
      data.transactions.length > 0 ||
      data.budgets.length > 0 ||
      data.goals.length > 0
    );
  }

  function uuid() {
    return crypto.randomUUID();
  }

  function validUUID(value) {
    return typeof value === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
  }

  async function loadCloud(user) {
    const tables = ["transactions", "budgets", "goals"];

    const results = await Promise.all(
      tables.map(table =>
        client.from(table).select("*").eq("user_id", user.id)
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
        saved: Number(x.current_amount || 0)
      }))
    };
  }

  function prepareRows(table, items, userId) {
    return items.map(item => {
      if (!validUUID(item.id)) item.id = uuid();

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
    if (!cloudReady || !currentUser) return;

    if (syncing) {
      syncAgain = true;
      return;
    }

    syncing = true;

    try {
      do {
        syncAgain = false;

        const tables = ["transactions", "budgets", "goals"];

        for (const table of tables) {
          const data = prepareRows(table, db[table], currentUser.id);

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
      } while (syncAgain && cloudReady);

      hideNotice();
    } catch (error) {
      console.error("Erro na sincronização:", error);
      showNotice(
        "Não foi possível sincronizar os dados. Verifique sua conexão."
      );
    } finally {
      syncing = false;
    }
  }

  function installSave() {
    window.save = function () {
      localStorage.setItem(
        "financeProDashboard",
        JSON.stringify(db)
      );

      render();
      syncCloud();
    };
  }

  function installLogout() {
    if ($("financeLogout")) return;

    const button = document.createElement("button");
    button.id = "financeLogout";
    button.textContent = "Sair da conta";

    button.style.cssText = `
      position:fixed;
      right:12px;
      bottom:12px;
      z-index:999;
      padding:10px 14px;
      background:#e15c67;
      color:white;
      border:0;
      border-radius:8px;
      cursor:pointer;
    `;

    button.onclick = async () => {
      cloudReady = false;
      await client.auth.signOut();
      location.reload();
    };

    document.body.appendChild(button);
  }

  function showPaywall(message) {
    cloudReady = false;

    const app = document.querySelector(".app");
    if (app) app.style.display = "none";

    $("financeAuth")?.remove();
    $("financePaywall")?.remove();
    $("financeLogout")?.remove();

    const box = document.createElement("div");
    box.id = "financePaywall";

    box.style.cssText = `
      max-width:420px;
      margin:50px auto;
      padding:25px;
      background:white;
      color:#18243b;
      border-radius:15px;
      font-family:Arial,sans-serif;
      box-shadow:0 5px 25px #0002;
      text-align:center;
    `;

    box.innerHTML = `
      <h2>Financeiro Pro</h2>
      <h1 style="color:#4169e1;font-size:36px">R$ 9,90</h1>
      <p>Tenha acesso ao painel por 30 dias.</p>
      <p style="font-size:13px;color:#666">
        Após o período, será necessário realizar uma nova compra.
      </p>

      <button id="payButton"
        style="width:100%;padding:14px;background:#15966b;color:white;border:0;border-radius:8px;font-size:16px;margin-top:12px">
        Assinar por R$ 9,90
      </button>

      <button id="checkPaymentButton"
        style="width:100%;padding:12px;background:#4169e1;color:white;border:0;border-radius:8px;margin-top:10px">
        Já paguei — verificar pagamento
      </button>

      <button id="payLogout"
        style="width:100%;padding:12px;background:#eee;color:#333;border:0;border-radius:8px;margin-top:10px">
        Sair da conta
      </button>

      <p id="payMessage" style="font-size:13px;overflow-wrap:anywhere"></p>
    `;

    document.body.prepend(box);

    if (message) {
      $("payMessage").textContent = message;
    }
    
      $("payButton").onclick = async () => {
  const button = $("payButton");
  const output = $("payMessage");

  button.disabled = true;
  output.textContent = "Gerando seu link de pagamento...";

  try {
    const { data: sessionData, error: sessionError } =
      await client.auth.getSession();

    if (sessionError) throw sessionError;

    const token = sessionData.session?.access_token;

    if (!token) {
      throw new Error("Sua sessão expirou. Entre novamente na sua conta.");
    }

    const { data, error } = await client.functions.invoke(
      "create-payment-link",
      {
        body: {},
        headers: {
          Authorization: "Bearer " + token
        }
      }
    );

    if (error) throw error;

    if (!data?.payment_url) {
      throw new Error(
        data?.error || "Não foi possível gerar o pagamento."
      );
    }

    location.href = data.payment_url;

  } catch (error) {
    console.error("Erro no pagamento:", error);

    output.textContent =
      "Erro ao gerar pagamento: " +
      (error.message || "Tente novamente.");

    button.disabled = false;
  }
};
      location.href = data.payment_url;

  } catch (error) {
    console.error("Erro no pagamento:", error);
    output.textContent =
      "Erro ao gerar pagamento: " +
      (error.message || "Tente novamente.");

    button.disabled = false;
  }
};

  function getPaymentParams() {
    const params = new URLSearchParams(location.search);

    return {
      order_nsu: params.get("order_nsu"),
      transaction_nsu: params.get("transaction_nsu"),
      slug: params.get("slug")
    };
  }

  async function clearPaymentParams() {
    const cleanUrl = location.origin + location.pathname;
    history.replaceState({}, document.title, cleanUrl);
  }

  async function checkPaymentReturn(showResult) {
    const payment = getPaymentParams();

    if (
      !payment.order_nsu ||
      !payment.transaction_nsu ||
      !payment.slug
    ) {
      if (showResult) {
        const output = $("payMessage");
        if (output) {
          output.textContent =
            "Não encontramos os dados de retorno do pagamento. Se acabou de pagar, aguarde alguns instantes e tente novamente.";
        }
      }
      return false;
    }

    try {
      const { data, error } = await client.functions.invoke(
        "confirm-payment",
        {
          body: {
            order_nsu: payment.order_nsu,
            transaction_nsu: payment.transaction_nsu,
            slug: payment.slug
          }
        }
      );

      if (error) throw error;

      if (!data?.success || data?.paid !== true) {
        throw new Error(
          data?.message || "Pagamento ainda não confirmado."
        );
      }

      await clearPaymentParams();

      if (showResult) {
        const output = $("payMessage");
        if (output) {
          output.textContent =
            "Pagamento confirmado! Carregando seu painel...";
        }
      }

      return true;
    } catch (error) {
      console.error("Erro ao confirmar pagamento:", error);

      if (showResult) {
        const output = $("payMessage");
        if (output) {
          output.textContent =
            error.message || "Não foi possível confirmar o pagamento.";
        }
      }

      return false;
    }
  }

  async function hasActiveSubscription(user) {
    const { data, error } = await client
      .from("subscriptions")
      .select("status, expires_at")
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) throw error;

    return !!data &&
      data.status === "active" &&
      data.expires_at &&
      new Date(data.expires_at).getTime() > Date.now();
  }

  async function start(user) {
    showMessage("Verificando sua conta...");

    currentUser = user;

    const isAdmin =
      (user.email || "").toLowerCase() === ADMIN_EMAIL;

    if (!isAdmin) {
      const payment = getPaymentParams();

      if (
        payment.order_nsu &&
        payment.transaction_nsu &&
        payment.slug
      ) {
        const confirmed = await checkPaymentReturn(false);

        if (!confirmed) {
          showPaywall(
            "Ainda não conseguimos confirmar seu pagamento. Tente verificar novamente."
          );
          return;
        }
      }

      let active = false;

      try {
        active = await hasActiveSubscription(user);
      } catch (error) {
        console.error(error);
        showPaywall(
          "Não foi possível verificar sua assinatura. Tente novamente."
        );
        return;
      }

      if (!active) {
        showPaywall(
          "Sua assinatura não está ativa. Assine para liberar o painel."
        );
        return;
      }
    }

    let cloud;

    try {
      cloud = await loadCloud(user);
    } catch (error) {
      showMessage("Erro ao carregar dados: " + error.message);
      return;
    }

    const local = getLocalData();

    if (!hasData(cloud) && hasData(local)) {
      const importLocal = confirm(
        "Encontramos dados salvos neste aparelho. Deseja importar esses dados para sua conta?"
      );

      if (importLocal) {
        db = local;
      } else {
        db = cloud;
      }
    } else {
      db = cloud;
    }

    localStorage.setItem(
      "financeProDashboard",
      JSON.stringify(db)
    );

    const app = document.querySelector(".app");
    const loginBox = $("financeAuth");

    if (loginBox) loginBox.remove();
    $("financePaywall")?.remove();

    app.style.display = "";

    installSave();
    installLogout();

    cloudReady = true;

    try {
      render();
    } catch (error) {
      console.error("Erro ao mostrar painel:", error);
      showNotice(
        "Ocorreu um erro ao montar o painel. Atualize a página."
      );
      return;
    }

    syncCloud();
  }

  function createLogin() {
    const app = document.querySelector(".app");

    if (!app) {
      alert("Painel financeiro não encontrado.");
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

      <p id="authMessage"
        style="font-size:13px;overflow-wrap:anywhere"></p>
    `;

    document.body.prepend(box);

    async function authenticate(create) {
      const email = $("authEmail").value.trim();
      const password = $("authPass").value;

      if (!email || password.length < 6) {
        showMessage(
          "Informe um e-mail válido e uma senha com pelo menos 6 caracteres."
        );
        return;
      }

      $("authLogin").disabled = true;
      $("authRegister").disabled = true;

      showMessage("Aguarde...");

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
          showMessage(
            "Cadastro realizado! Verifique seu e-mail e confirme sua conta antes de entrar."
          );
          return;
        }

        if (result.data.user) {
          await start(result.data.user);
        }
      } catch (error) {
        showMessage("Erro: " + error.message);
      } finally {
        if ($("authLogin")) $("authLogin").disabled = false;
        if ($("authRegister")) $("authRegister").disabled = false;
      }
    }

    $("authLogin").onclick = () => authenticate(false);
    $("authRegister").onclick = () => authenticate(true);
  }

  try {
    await loadLibrary();

    client = window.supabase.createClient(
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

    createLogin();

    const { data, error } = await client.auth.getSession();

    if (error) throw error;

    if (data.session) {
      await start(data.session.user);
    }
  } catch (error) {
    console.error(error);
    showMessage("Erro ao iniciar: " + error.message);
  }
})();
