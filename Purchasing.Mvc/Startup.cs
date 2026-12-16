// This Startup file is based on ASP.NET Core new project templates and is included
// as a starting point for DI registration and HTTP request processing pipeline configuration.
// This file will need updated according to the specific scenario of the application being upgraded.
// For more information on ASP.NET Core startup files, see https://docs.microsoft.com/aspnet/core/fundamentals/startup

using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Castle.MicroKernel.Registration;
using Castle.MicroKernel.SubSystems.Configuration;
using Castle.Windsor;
using Castle.Windsor.Installer;
using UCDArch.Data.NHibernate;
using Purchasing.Core.Domain;
using Purchasing.Mvc.Logging;
using Serilog;
using AspNetCore.Security.CAS;
using Purchasing.Mvc.Handlers;
using Microsoft.AspNetCore.Authorization;
using CommonServiceLocator;
using UCDArch.Web.IoC;
using UCDArch.Web.ModelBinder;
using Purchasing.Mvc.Services;
using Microsoft.AspNetCore.Mvc.ModelBinding.Binders;
using Purchasing.Mvc.Attributes;
using Purchasing.Core.Models.Configuration;
using Purchasing.Core.Services;
using Purchasing.Mvc.Infrastructure.Vite;
using Purchasing.Mvc.Infrastructure.ModernUi;
using UCD.Rosetta.Client.Core;
using UCD.Rosetta.Client.Core.Extensions;
using IClient = UCD.Rosetta.Client.Generated.IClient;

namespace Purchasing.Mvc
{
    public class Startup
    {
        public Startup(IConfiguration configuration)
        {
            Configuration = configuration;
        }

        public IConfiguration Configuration { get; }
        private string SandboxName => Configuration["LocalLogin:SandboxName"];
        private bool IsSandbox => !string.IsNullOrWhiteSpace(SandboxName);

        public void ConfigureContainer(IWindsorContainer container)
        {
            ServiceLocator.SetLocatorProvider(() => new WindsorServiceLocator(container));
            NHibernateSessionConfiguration.Mappings.UseFluentMappings(typeof(Approval).Assembly);
            container.Install(
                new ComponentInstaller(new ElasticCloudIndexBackend(new SearchEndpoint(Configuration)), Configuration.GetValue<bool>("RosettaDirectorySearch:Enabled")));
        }

        public void ConfigureServices(IServiceCollection services)
        {
            services.AddHostedService<ViteDevelopmentServer>();

            services.AddMvc(options =>
            {
                // place EntityModelBinderProvider just before the ComplexObjectModelBinderProvider
                options.ModelBinderProviders.Insert(
                    options.ModelBinderProviders.IndexOf(options.ModelBinderProviders.OfType<ComplexObjectModelBinderProvider>().First()),
                    new EntityModelBinderProvider());
            })
            .AddNewtonsoftJson(options =>
            {
                options.UseMemberCasing();
                options.SerializerSettings.Error += (sender, args) =>
                    {
                        Log.Logger.Warning(args.ErrorContext.Error, "JSON Serialization Error: {message}", args.ErrorContext.Error.Message);
                    };
                options.SerializerSettings.ContractResolver = new EntityJsonContractResolver();
            })
            // Allow standard Windsor behavior for services injected into controllers...
            .AddControllersAsServices()
            .AddRazorOptions(options => options.ViewLocationExpanders.Add(new ModernUiViewLocationExpander()));


            var authentication = services.AddAuthentication(options =>
            {
                options.DefaultScheme = CookieAuthenticationDefaults.AuthenticationScheme;
            })
            .AddCookie(options =>
                {
                    if (IsSandbox) options.Cookie.Name = $".Purchasing.{SandboxName}.Auth";
                    options.LoginPath = new PathString("/LogOn");
                    options.Events.OnRedirectToAccessDenied = context =>
                    {
                        context.Response.StatusCode = 401;
                        return Task.CompletedTask;
                    };
                });

            if (IsSandbox)
            {
                // Browsers share cookies across localhost ports, including other development apps.
                services.AddAntiforgery(options => options.Cookie.Name = $".Purchasing.{SandboxName}.Antiforgery");
                services.Configure<CookieTempDataProviderOptions>(options => options.Cookie.Name = $".Purchasing.{SandboxName}.TempData");
            }
            else
            {
                authentication.AddCAS(options => options.CasServerUrlBase = Configuration["CasUrl"]);
            }
            services.AddAuthorization(options =>
            {
                // Assets can be managed by role or auth token (API)
                options.AddPolicy(Role.Codes.Admin, policy => policy.Requirements.Add(new RoleAccessRequirement(Role.Codes.Admin)));
                options.AddPolicy(Role.Codes.DepartmentalAdmin, policy => policy.Requirements.Add(new RoleAccessRequirement(Role.Codes.DepartmentalAdmin)));
                options.AddPolicy(Role.Codes.Requester, policy => policy.Requirements.Add(new RoleAccessRequirement(Role.Codes.Requester)));
                options.AddPolicy(Role.Codes.Approver, policy => policy.Requirements.Add(new RoleAccessRequirement(Role.Codes.Approver)));
                options.AddPolicy(Role.Codes.AccountManager, policy => policy.Requirements.Add(new RoleAccessRequirement(Role.Codes.AccountManager)));
                options.AddPolicy(Role.Codes.Purchaser, policy => policy.Requirements.Add(new RoleAccessRequirement(Role.Codes.Purchaser)));
                options.AddPolicy(Role.Codes.EmulationUser, policy => policy.Requirements.Add(new RoleAccessRequirement(Role.Codes.EmulationUser)));
                options.AddPolicy(Role.Codes.Reviewer, policy => policy.Requirements.Add(new RoleAccessRequirement(Role.Codes.Reviewer)));
                options.AddPolicy(Role.Codes.SscAdmin, policy => policy.Requirements.Add(new RoleAccessRequirement(Role.Codes.SscAdmin)));
                options.AddPolicy(Role.Codes.AdminWorkgroup, policy => policy.Requirements.Add(new RoleAccessRequirement(Role.Codes.AdminWorkgroup)));
                options.AddPolicy(Role.Codes.AdhocAccountManager, policy => policy.Requirements.Add(new RoleAccessRequirement(Role.Codes.AdhocAccountManager)));
            });

            services.AddDistributedMemoryCache();
            services.AddSession(options =>
            {
                if (IsSandbox) options.Cookie.Name = $".Purchasing.{SandboxName}.Session";
                options.IdleTimeout = TimeSpan.FromMinutes(30);
                options.Cookie.HttpOnly = true;
                options.Cookie.IsEssential = true;
            });

            services.AddScoped<IAuthorizationHandler, VerifyRoleAccessHandler>();

            services.AddSingleton<IHttpContextAccessor, HttpContextAccessor>();
            services.AddScoped<IReportService, ReportService>();

            if (Configuration.GetValue<bool>("RosettaDirectorySearch:Enabled"))
            {
                services.AddRosettaClient(options => Configuration.GetSection("RosettaClient").Bind(options));
                services.AddSingleton<IClient>(provider => provider.GetRequiredService<RosettaClient>().Api);
            }

            services.Configure<LDAPSettings>(Configuration);
            services.Configure<SendGridSettings>(Configuration);

            services.Configure<AggieEnterpriseOptions>(Configuration.GetSection("AggieEnterprise"));
            services.AddTransient<IAggieEnterpriseService, AggieEnterpriseService>();
            services.AddTransient<IAeLookupsService, AeLookupsService>();
        }

        public void Configure(IApplicationBuilder app, IWebHostEnvironment env)
        {
            app.UseMiddleware<CorrelationIdMiddleware>();

            if (env.IsDevelopment())
            {
                app.UseDeveloperExceptionPage();
            }
            else
            {
                app.UseExceptionHandler("/Error/Index");
                app.UseStatusCodePages(context =>
                {
                    switch (context.HttpContext.Response.StatusCode)
                    {
                        case StatusCodes.Status401Unauthorized:
                            if (context.HttpContext.Items.TryGetValue(AuthenticateListView.BLOCK_401_TO_302_REDIRECT, out var blockRedirect))
                            {
                                if ((bool)blockRedirect)
                                {
                                    return Task.CompletedTask;
                                }
                            }
                            context.HttpContext.Response.Redirect("/Error/NotAuthorized");
                            break;
                        case StatusCodes.Status403Forbidden:
                            context.HttpContext.Response.Redirect("/Error/NotAuthorized");
                            break;
                        case StatusCodes.Status404NotFound:
                            context.HttpContext.Response.Redirect("/Error/FileNotFound");
                            break;
                        default:
                            context.HttpContext.Response.Redirect("/Error/Index");
                            break;
                    }
                    return Task.CompletedTask;
                });
            }

            if (IsSandbox)
            {
                if (!env.IsDevelopment() || !Configuration.GetValue<bool>("LocalLogin:Enabled"))
                    throw new InvalidOperationException("The sandbox requires Development and local login.");
            }
            else
            {
                app.UseHttpsRedirection();
            }
            app.UseStaticFiles();
            app.UseSerilogRequestLogging();

            app.UseRouting();
            app.UseAuthentication();

            app.UseAuthorization();
            app.UseSession();
            app.UseEndpoints(endpoints =>
            {
                endpoints.MapControllerRoute(
                    name: "default",
                    pattern: "{controller=Home}/{action=Index}/{id?}");
            });
        }
    }
}
