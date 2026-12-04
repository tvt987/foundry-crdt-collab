# syntax=docker/dockerfile:1

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY FoundryCrdt.sln ./
COPY src/FoundryCrdt.Core/FoundryCrdt.Core.csproj src/FoundryCrdt.Core/
COPY src/FoundryCrdt.Api/FoundryCrdt.Api.csproj src/FoundryCrdt.Api/
COPY tests/FoundryCrdt.Tests/FoundryCrdt.Tests.csproj tests/FoundryCrdt.Tests/
RUN dotnet restore FoundryCrdt.sln

COPY . .
RUN dotnet test FoundryCrdt.sln -c Release --no-restore
RUN dotnet publish src/FoundryCrdt.Api/FoundryCrdt.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
USER app

ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080

COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "FoundryCrdt.Api.dll"]
