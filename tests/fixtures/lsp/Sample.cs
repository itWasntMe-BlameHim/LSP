namespace Bludata.Exemplo
{
    public class Pessoa
    {
        public string Nome { get; set; }

        public string Saudacao() => $"Olá, {Nome}";
    }
}
