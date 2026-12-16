FROM mcr.microsoft.com/dotnet/sdk:10.0 AS database-build
WORKDIR /src
RUN dotnet tool install --tool-path /tools microsoft.sqlpackage --version 170.2.70 --allow-roll-forward
COPY PurchasingTP.AzureDb PurchasingTP.AzureDb
COPY sandbox/Seed.targets sandbox/seed.sql sandbox/
RUN --mount=type=cache,id=purchasing-nuget,target=/root/.nuget/packages \
    dotnet build PurchasingTP.AzureDb/PurchasingTP.AzureDb.sqlproj -c Release -o /database \
    -p:SqlServer2022=true -p:DirectoryBuildTargetsPath=/src/sandbox/Seed.targets

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS database
ENV DOTNET_ROLL_FORWARD=Major HOME=/tmp
COPY --from=database-build /tools /tools
COPY --from=database-build /database/PurchasingTP.AzureDb.dacpac /Sandbox.dacpac
USER app
ENTRYPOINT ["/bin/sh", "-ec", "exec /tools/sqlpackage /Action:Publish /SourceFile:/Sandbox.dacpac \"/TargetConnectionString:Server=sql;Database=PrePurchasing;User ID=sa;Password=$MSSQL_SA_PASSWORD;Encrypt=True;TrustServerCertificate=True\""]

FROM mcr.microsoft.com/dotnet/sdk:10.0.402 AS core
WORKDIR /src
COPY global.json .
COPY UCDArch UCDArch
COPY Purchasing.Core Purchasing.Core

FROM core AS index-build
COPY Purchasing.Jobs.Common Purchasing.Jobs.Common
COPY Purchasing.Jobs.CreateOrderIndexes Purchasing.Jobs.CreateOrderIndexes
COPY Purchasing.Jobs.UpdateLookupIndexes Purchasing.Jobs.UpdateLookupIndexes
RUN --mount=type=cache,id=purchasing-nuget,target=/root/.nuget/packages \
    dotnet publish Purchasing.Jobs.CreateOrderIndexes -c Release -o /orders && \
    dotnet publish Purchasing.Jobs.UpdateLookupIndexes -c Release -o /lookups

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS index
WORKDIR /app
COPY --from=index-build /orders orders
COPY --from=index-build /lookups lookups
RUN echo '{}' > appsettings.json
USER app
ENTRYPOINT ["/bin/sh", "-ec", "dotnet orders/Purchasing.Jobs.CreateOrderIndexes.dll && dotnet lookups/Purchasing.Jobs.UpdateLookupIndexes.dll"]

FROM node:22-bookworm-slim AS node
FROM core AS build
COPY --from=node /usr/local/ /usr/local/
COPY .config/dotnet-tools.json .config/
COPY Purchasing.WS Purchasing.WS
COPY Purchasing.Mvc/Purchasing.Mvc.csproj Purchasing.Mvc/
RUN --mount=type=cache,id=purchasing-nuget,target=/root/.nuget/packages \
    dotnet tool restore && dotnet restore Purchasing.Mvc
COPY client client
COPY Purchasing.Mvc Purchasing.Mvc
COPY sandbox/SandboxAssetsTagHelper.cs Purchasing.Mvc/TagHelpers/
RUN --mount=type=cache,id=purchasing-nuget,target=/root/.nuget/packages \
    --mount=type=cache,id=purchasing-npm,target=/root/.npm \
    dotnet publish Purchasing.Mvc -c Release --no-restore -o /publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS app
RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/* \
    && install -d -o app -g app /home/app/.aspnet/DataProtection-Keys
WORKDIR /app
# Match the versioned DataTables resources in Views/History/Index.cshtml.
ADD --checksum=sha256:b4d48bbdbc0eddb8809242ee2d52379f697a9a14b83ff70d9ee67747f00ac1ca --chmod=644 https://cdn.datatables.net/buttons/1.6.5/css/buttons.dataTables.css wwwroot/datatables/
ADD --checksum=sha256:bdfa016be6eabc7b06a461a4de814b3c3eff78f81b5d488baac27292bc5bca26 --chmod=644 https://cdn.datatables.net/fixedheader/3.1.7/css/fixedHeader.dataTables.css wwwroot/datatables/
ADD --checksum=sha256:4cbc1e052d39195a41d2391e51eced10ed3b6516fabdd298454fadb96012ec91 --chmod=644 https://cdn.datatables.net/v/dt/jszip-2.5.0/dt-1.10.22/b-1.6.5/b-html5-1.6.5/fh-3.1.7/datatables.min.js wwwroot/datatables/
RUN chmod 755 wwwroot/datatables
COPY --from=build /publish .
USER app
ENTRYPOINT ["dotnet", "Purchasing.Mvc.dll"]

FROM nginx:1.28-alpine AS web
COPY sandbox/nginx.conf /etc/nginx/conf.d/default.conf
